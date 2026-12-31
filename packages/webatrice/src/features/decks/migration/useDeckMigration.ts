import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'react-redux';
import { useTranslation } from 'react-i18next';

import { server } from '@cockatrice/datatrice';
import { useWebClient } from '@cockatrice/datatrice/react';
import type { ServerInfo_DeckStorage_TreeItem } from '@cockatrice/sockatrice/generated';
import { ServerInfo_User_UserLevelFlag } from '@cockatrice/sockatrice/generated';
import { newRequestId, useDeckListRequest, useReduxEffect, useUnloadRisk } from '@app/hooks';
import {
  importCustomSetFiles, importReplayFiles, type CardSourceImportSummary, type ImportSummary, type LookupFailure,
  type LookupResult,
} from '@app/services';
import { useAppSelector, type RootState } from '@app/store';

import {
  buildImportedDeckCod,
  countResolvedRows,
  importFailure,
  lookupImportEntries,
  resolvedImportColorIdentity,
  resolveWithLookups,
  unansweredLookup,
  type ImportEntry,
  type ImportLookups,
} from '../deckImport';
import { extraZoneSummary } from '../deckFiles';
import { exceedsDeckStorageLimit } from '../deckStorageSize';
import type { SourceFile } from './fileSources';
import {
  canApplyDeckImportStep,
  classifySources,
  conflictsWithServer,
  DEFAULT_DESTINATION,
  existingNameIndex,
  planDeckImport,
  scanDeckSource,
  type ClassifiedSources,
  type ConflictChoice,
  type DeckImportSkipReason,
  type DeckScanProblem,
  type PlannedFolder,
  type PlannedUpload,
  type ScannedDeck,
} from './migrationPlan';
import { runPaced, SERVER_PACING, type SettledOutcome, type TaskOutcome } from './pacedQueue';

const RESPONSE_CHAT_FLOOD = 18;
const UPLOAD_TIMEOUT_MS = 20_000;
const FOLDER_TIMEOUT_MS = 8_000;

export type MigrationStage = 'source' | 'scanning' | 'preview' | 'importing' | 'done';

export type MigrationLeg = 'replays' | 'customSets' | 'decks';

export interface DeckPreview {
  id: string;
  name: string;
  fileName: string;
  folder: string[];
  cardCount: number;
  format: string;
  unknownCount: number;
  /** Cards Scryfall gave no answer about, so they may well exist. */
  uncheckedCount: number;
  /** Known cards whose printing Scryfall gave no answer about. */
  uncheckedPrintingCount: number;
  extraZones: Array<{ zone: string; count: number }>;
  ignored: string[];
  onServer: boolean;
  problem?: DeckScanProblem;
}

export type DeckFailure = 'flood' | 'server' | 'timeout' | 'folder' | 'storageLimit';

export interface DeckMigrationResult {
  imported: Array<{
    id: string; deckId?: number; name: string; path: string; renamedFrom?: string;
    unknownCount: number; uncheckedCount: number; uncheckedPrintingCount: number;
  }>;
  skipped: Array<{ name: string; reason: DeckImportSkipReason | DeckScanProblem }>;
  failed: Array<{ name: string; reason: DeckFailure; code?: number; folder?: string }>;
  notStarted: number;
  stopped?: 'disconnected' | 'cancelled';
}

export interface MigrationResult {
  decks: DeckMigrationResult | null;
  replays: ImportSummary | null;
  customSets: CardSourceImportSummary | null;
  stoppedLegs: MigrationLeg[];
  legErrors: Array<{ leg: MigrationLeg; destinationChanged?: boolean }>;
}

interface PendingResponse {
  resolve: (outcome: { ok: boolean; code?: number; deckId?: number }) => void;
  timer: ReturnType<typeof setTimeout>;
}

function deckPreview(scanned: ScannedDeck, lookups: ImportLookups | null, onServer: boolean): DeckPreview {
  const deck = scanned.deck;
  const rows = deck && lookups ? resolveWithLookups(deck.cards, lookups) : [];
  const cardCount = deck?.cards.reduce((sum, c) => sum + c.quantity, 0) ?? 0;
  const { missing, unchecked, uncheckedPrintings } = countResolvedRows(rows);
  return {
    id: scanned.id,
    name: deck?.name ?? scanned.fileName,
    fileName: scanned.fileName,
    folder: scanned.folder,
    cardCount,
    format: deck?.format ?? '',
    unknownCount: missing,
    uncheckedCount: lookups ? unchecked : cardCount,
    uncheckedPrintingCount: uncheckedPrintings,
    extraZones: extraZoneSummary(deck?.extraZonesXml),
    ignored: scanned.ignored ?? [],
    onServer,
    ...(scanned.problem ? { problem: scanned.problem } : {}),
  };
}

function folderPath(folder: PlannedFolder): string {
  return folder.parent ? `${folder.parent}/${folder.name}` : folder.name;
}

function isUnder(path: string, folder: string): boolean {
  return path === folder || path.startsWith(`${folder}/`);
}

function processedCount(summary: ImportSummary): number {
  return summary.imported.length + summary.skipped.length + summary.failed.length;
}

function keepAnswers(previous: ImportLookups['byName'], next: ImportLookups['byName']): ImportLookups['byName'] {
  const answered = (lookup: LookupResult | undefined) => !lookup || lookup.failure ? 0 : lookup.printingFailure ? 1 : 2;
  return new Map([...previous, ...[...next].filter(([key, lookup]) => answered(lookup) >= answered(previous.get(key)))]);
}

class DestinationChangedError extends Error {}

async function lookUpCards(entries: readonly ImportEntry[]): Promise<ImportLookups | null> {
  try {
    return entries.length ? await lookupImportEntries(entries) : { hinted: new Map(), byName: new Map() };
  } catch (error) {
    console.error('Failed to look up the cards of the imported decks', error);
    return null;
  }
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function useDeckMigration() {
  const { t } = useTranslation();
  const webClient = useWebClient();
  const store = useStore<RootState>();
  const session = useAppSelector(server.Selectors.selectSessionEpoch);
  const { listing, request, isCurrent } = useDeckListRequest();
  const cachedRoot = useAppSelector(server.Selectors.getBackendDecks)?.root;
  const isConnected = useAppSelector(server.Selectors.getIsConnected);
  const userLevel = useAppSelector(server.Selectors.getUser)?.userLevel ?? 0;
  const registered = (userLevel & ServerInfo_User_UserLevelFlag.IsRegistered) !== 0;
  const root = isConnected && registered && listing.status === 'ready' ? cachedRoot : undefined;
  const storageNotice = !isConnected ? t('DeckMigration.offline')
    : !registered ? t('DeckMigration.guest')
      : listing.status === 'failed' ? t('DeckMigration.listFailed')
        : listing.status === 'pending' ? t('DeckMigration.waitForDecks') : null;
  const canStoreDecks = !!root;

  const [stage, setStage] = useState<MigrationStage>('source');
  const [sources, setSources] = useState<ClassifiedSources | null>(null);
  const [scanned, setScanned] = useState<ScannedDeck[]>([]);
  const [lookups, setLookups] = useState<ImportLookups | null>(null);
  const [rechecking, setRechecking] = useState(false);
  const [scanProgress, setScanProgress] = useState({ done: 0, total: 0, checkingCards: false });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [destination, setDestination] = useState(DEFAULT_DESTINATION);
  const [choice, setChoice] = useState<ConflictChoice>('skip');
  const [includeReplays, setIncludeReplays] = useState(true);
  const [includeCustomSets, setIncludeCustomSets] = useState(true);
  const [progress, setProgress] = useState({ done: 0, total: 0, current: '', creatingFolder: false });
  const [leg, setLeg] = useState<MigrationLeg | null>(null);
  const [stopping, setStopping] = useState(false);
  const [result, setResult] = useState<MigrationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  useUnloadRisk(stage === 'importing');

  const run = useRef(0);
  const cancelled = useRef(false);
  const uploads = useRef(new Map<string, PendingResponse>());
  const folders = useRef(new Map<string, PendingResponse>());

  useEffect(() => () => {
    run.current += 1;
    cancelled.current = true;
    for (const pending of [...uploads.current.values(), ...folders.current.values()]) {
      clearTimeout(pending.timer);
    }
  }, []);

  const settle = (map: Map<string, PendingResponse>, key: string | undefined, outcome: { ok: boolean; code?: number; deckId?: number }) => {
    const pending = key === undefined ? undefined : map.get(key);
    if (pending) {
      clearTimeout(pending.timer);
      map.delete(key!);
      pending.resolve(outcome);
    }
  };

  useReduxEffect<{ path: string; treeItem: ServerInfo_DeckStorage_TreeItem; requestId?: string }>(({ payload }) => {
    settle(uploads.current, payload.requestId, { ok: true, deckId: payload.treeItem.id });
  }, server.Types.DECK_UPLOAD, []);

  useReduxEffect<{ responseCode: number; requestId?: string }>(({ payload }) => {
    settle(uploads.current, payload.requestId, { ok: false, code: payload.responseCode });
  }, server.Types.DECK_UPLOAD_FAILED, []);

  useReduxEffect<{ path: string; dirName: string; requestId?: string }>(({ payload }) => {
    settle(folders.current, payload.requestId, { ok: true });
  }, server.Types.DECK_NEW_DIR, []);

  useReduxEffect<{ responseCode: number; requestId?: string }>(({ payload }) => {
    settle(folders.current, payload.requestId, { ok: false, code: payload.responseCode });
  }, server.Types.DECK_NEW_DIR_FAILED, []);

  const awaitResponse = (map: Map<string, PendingResponse>, key: string, timeoutMs: number) =>
    new Promise<{ ok: boolean; code?: number; deckId?: number }>((resolve) => {
      const timer = setTimeout(() => {
        map.delete(key);
        resolve({ ok: false });
      }, timeoutMs);
      map.set(key, { resolve, timer });
    });

  const reset = useCallback(() => {
    run.current += 1;
    setRechecking(false);
    setStage('source');
    setSources(null);
    setScanned([]);
    setLookups(null);
    setSelected(new Set());
    setResult(null);
    setError(null);
  }, []);

  const addSources = useCallback(async (files: SourceFile[]) => {
    const current = ++run.current;
    setError(null);
    const classified = classifySources(files);
    if (!classified.decks.length && !classified.replays.length && !classified.customSets.length) {
      setError(t('DeckMigration.error.nothingFound'));
      return;
    }
    // A cached tree may predate a failed refresh or a visibility change on another device.
    const level = server.Selectors.getUser(store.getState())?.userLevel ?? 0;
    if (classified.decks.length && (level & ServerInfo_User_UserLevelFlag.IsRegistered)) {
      request();
    }
    setSources(classified);
    setStage('scanning');
    setScanProgress({ done: 0, total: classified.decks.length, checkingCards: false });
    const out: ScannedDeck[] = [];
    for (let i = 0; i < classified.decks.length; i++) {
      out.push(await scanDeckSource(classified.decks[i], `deck-${i}`));
      if (i % 10 === 9) {
        if (current !== run.current) {
          return;
        }
        setScanProgress({ done: i + 1, total: classified.decks.length, checkingCards: false });
        await yieldToBrowser();
      }
    }
    if (current !== run.current) {
      return;
    }
    setScanned(out);
    setScanProgress({ done: out.length, total: out.length, checkingCards: true });
    const found = await lookUpCards(out.flatMap((s) => s.deck?.cards ?? []));
    if (current !== run.current) {
      return;
    }
    setLookups(found);
    setSelected(new Set(out.filter((s) => s.deck).map((s) => s.id)));
    setStage('preview');
  }, [t, request, store]);

  const previews = useMemo(() => {
    const index = existingNameIndex(root);
    return scanned.map((s) => deckPreview(s, lookups, conflictsWithServer(s, destination.trim(), index)));
  }, [scanned, lookups, root, destination]);

  const plan = useMemo(
    () => planDeckImport(scanned, root, { destination: destination.trim(), choice, selected }),
    [scanned, root, destination, choice, selected],
  );

  // Only the decks this import would upload. The notice offers to import anyway, which is wrong for any other deck.
  const uncheckedEntries = useMemo((): ImportEntry[] => {
    const uploading = new Set(plan.uploads.map((upload) => upload.id));
    return scanned.filter((s) => uploading.has(s.id)).flatMap((s) => s.deck?.cards ?? [])
      .filter((entry) => !lookups || unansweredLookup(resolveWithLookups([entry], lookups)[0].lookup));
  }, [scanned, plan, lookups]);
  const lookupFailure = useMemo((): LookupFailure | null => {
    if (lookups) {
      return importFailure(resolveWithLookups(uncheckedEntries, lookups));
    }
    return uncheckedEntries.length ? 'failed' : null;
  }, [uncheckedEntries, lookups]);

  const recheckCards = async () => {
    if (stage !== 'preview' || rechecking || !lookupFailure) {
      return;
    }
    const current = run.current;
    setRechecking(true);
    // With no lookups at all, a partial answer would make every other deck's cards look unknown, so check them all.
    const found = await lookUpCards(lookups ? uncheckedEntries : scanned.flatMap((s) => s.deck?.cards ?? []));
    if (current !== run.current) {
      return;
    }
    // A repeat can fail for a name that got an answer before, so keep every earlier answer.
    setLookups((previous) => previous && found ? {
      hinted: keepAnswers(previous.hinted, found.hinted),
      byName: keepAnswers(previous.byName, found.byName),
    } : found ?? previous);
    setRechecking(false);
  };

  const publicPaths = useMemo(
    () => [...new Set(plan.uploads.filter((upload) => upload.public).map((upload) => upload.path))],
    [plan],
  );
  // Consent belongs to this exact preview, including the listing, files, selection and conflict policy.
  const [consent, setConsent] = useState<{ plan: typeof plan; listing: typeof listing } | null>(null);
  const publicConfirmed = consent?.plan === plan && consent.listing === listing;
  const needsPublicConfirmation = publicPaths.length > 0 && !publicConfirmed;

  const toggle = useCallback((ids: readonly string[], on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) {
          next.add(id);
        } else {
          next.delete(id);
        }
      }
      return next;
    });
  }, []);

  const runDecks = async (current: number, outcome: DeckMigrationResult): Promise<void> => {
    const byId = new Map(scanned.map((s) => [s.id, s]));
    const previewById = new Map(previews.map((p) => [p.id, p]));
    for (const s of scanned) {
      if (s.problem && selected.has(s.id)) {
        outcome.skipped.push({ name: s.fileName, reason: s.problem });
      }
    }
    for (const skip of plan.skipped) {
      outcome.skipped.push({ name: byId.get(skip.id)?.deck?.name ?? '', reason: skip.reason });
    }

    type Step = { kind: 'folder'; folder: PlannedFolder } | { kind: 'upload'; upload: PlannedUpload };
    const steps: Step[] = [
      ...plan.folders.map((folder) => ({ kind: 'folder' as const, folder })),
      ...plan.uploads.map((upload) => ({ kind: 'upload' as const, upload })),
    ];
    const failures = new Map<number, { reason: DeckFailure; code?: number }>();
    const failedFolders = new Map<string, { reason: DeckFailure; code?: number }>();
    const failedFolderOf = (path: string) => [...failedFolders.keys()].find((folder) => isUnder(path, folder));
    setProgress({ done: 0, total: plan.uploads.length, current: '', creatingFolder: false });
    let uploaded = 0;

    const task = async (step: Step, index: number): Promise<TaskOutcome> => {
      const state = store.getState();
      if (current !== run.current || !server.Selectors.getIsConnected(state)) {
        return 'stop';
      }
      const latest = server.Selectors.getBackendDecks(state)?.root;
      const level = server.Selectors.getUser(state)?.userLevel ?? 0;
      if (!isCurrent() || !root || !latest || server.Selectors.selectSessionEpoch(state) !== session
        || !(level & ServerInfo_User_UserLevelFlag.IsRegistered)
        || !canApplyDeckImportStep(root, latest, step.kind === 'folder' ? step.folder : step.upload)) {
        throw new DestinationChangedError();
      }
      if (step.kind === 'folder') {
        setProgress((p) => ({ ...p, current: folderPath(step.folder), creatingFolder: true }));
        const requestId = newRequestId();
        const response = awaitResponse(folders.current, requestId, FOLDER_TIMEOUT_MS);
        webClient.request.session.deckNewDir(step.folder.parent, step.folder.name, requestId);
        const answer = await response;
        if (answer.ok) {
          failures.delete(index);
          return 'ok';
        }
        if (answer.code === RESPONSE_CHAT_FLOOD) {
          failures.set(index, { reason: 'flood', code: answer.code });
          return 'flood';
        }
        failures.set(index, answer.code === undefined ? { reason: 'timeout' } : { reason: 'server', code: answer.code });
        return 'failed';
      }
      const scannedDeck = byId.get(step.upload.id)!;
      const deck = scannedDeck.deck!;
      setProgress({ done: uploaded, total: plan.uploads.length, current: step.upload.name, creatingFolder: false });
      const rows = resolveWithLookups(deck.cards, lookups ?? { hinted: new Map(), byName: new Map() });
      const xml = buildImportedDeckCod(deck, rows, { name: step.upload.name, format: deck.format, t });
      if (exceedsDeckStorageLimit(xml)) {
        failures.set(index, { reason: 'storageLimit' });
        return 'failed';
      }
      const requestId = newRequestId();
      const response = awaitResponse(uploads.current, requestId, UPLOAD_TIMEOUT_MS);
      webClient.request.session.deckUpload(step.upload.path, 0, xml, undefined, resolvedImportColorIdentity(rows) || undefined, requestId);
      const answer = await response;
      if (answer.ok) {
        failures.delete(index);
        outcome.imported.push({
          id: step.upload.id,
          deckId: answer.deckId,
          name: step.upload.name,
          path: step.upload.path,
          unknownCount: previewById.get(step.upload.id)?.unknownCount ?? 0,
          uncheckedCount: previewById.get(step.upload.id)?.uncheckedCount ?? 0,
          uncheckedPrintingCount: previewById.get(step.upload.id)?.uncheckedPrintingCount ?? 0,
          ...(step.upload.renamedFrom ? { renamedFrom: step.upload.renamedFrom } : {}),
        });
        return 'ok';
      }
      if (answer.code === RESPONSE_CHAT_FLOOD) {
        failures.set(index, { reason: 'flood', code: answer.code });
        return 'flood';
      }
      failures.set(index, answer.code === undefined ? { reason: 'timeout' } : { reason: 'server', code: answer.code });
      return 'failed';
    };

    const settled = (step: Step, index: number, result: SettledOutcome) => {
      if (step.kind === 'folder') {
        if (result !== 'ok') {
          failedFolders.set(folderPath(step.folder), failures.get(index) ?? { reason: 'timeout' });
        }
        return;
      }
      uploaded += 1;
      const blocked = result === 'skipped' ? failedFolderOf(step.upload.path) : undefined;
      const failure = blocked !== undefined
        ? { code: failedFolders.get(blocked)?.code, reason: 'folder' as const, folder: blocked }
        : failures.get(index);
      if (failure) {
        outcome.failed.push({ name: step.upload.name, ...failure });
      }
      setProgress({ done: uploaded, total: plan.uploads.length, current: '', creatingFolder: false });
    };

    const skip = (step: Step) => failedFolderOf(step.kind === 'folder' ? step.folder.parent : step.upload.path) !== undefined;
    const ran = await runPaced(steps, task, settled, {
      ...SERVER_PACING,
      isCancelled: () => cancelled.current || current !== run.current,
      skip,
    });
    if (ran.stopped) {
      outcome.notStarted = steps.slice(ran.completed).filter((s) => s.kind === 'upload').length;
      outcome.stopped = server.Selectors.getIsConnected(store.getState()) ? 'cancelled' : 'disconnected';
    }
  };

  const start = async () => {
    if (!sources || stage !== 'preview' || needsPublicConfirmation) {
      return;
    }
    const current = ++run.current;
    setRechecking(false);
    cancelled.current = false;
    setStopping(false);
    setStage('importing');
    setError(null);
    const isCancelled = () => cancelled.current || current !== run.current;
    const paths = new Map([...sources.replays, ...sources.customSets].map((s) => [s.file, s.path]));
    const options = { relativePathOf: (file: File) => paths.get(file) ?? file.name, isCancelled };
    const outcome: MigrationResult = { decks: null, replays: null, customSets: null, stoppedLegs: [], legErrors: [] };

    const localLeg = async <S extends ImportSummary>(
      name: 'replays' | 'customSets',
      files: readonly File[],
      importFiles: (files: readonly File[], opts: typeof options) => Promise<S>,
    ): Promise<S | null> => {
      if (isCancelled()) {
        outcome.stoppedLegs.push(name);
        return null;
      }
      setLeg(name);
      try {
        const summary = await importFiles(files, options);
        if (processedCount(summary) < files.length) {
          outcome.stoppedLegs.push(name);
        }
        return summary;
      } catch (failure) {
        console.error(`Failed to import ${name}`, failure);
        outcome.legErrors.push({ leg: name });
        return null;
      }
    };

    if (includeReplays && sources.replays.length) {
      outcome.replays = await localLeg('replays', sources.replays.map((s) => s.file), importReplayFiles);
    }
    if (includeCustomSets && sources.customSets.length) {
      outcome.customSets = await localLeg('customSets', sources.customSets.map((s) => s.file), importCustomSetFiles);
    }
    if (canStoreDecks && plan.uploads.length + plan.skipped.length + scanned.filter((s) => s.problem).length > 0) {
      const decks: DeckMigrationResult = { imported: [], skipped: [], failed: [], notStarted: 0 };
      outcome.decks = decks;
      if (isCancelled()) {
        decks.notStarted = plan.uploads.length;
        decks.stopped = 'cancelled';
      } else {
        setLeg('decks');
        try {
          await runDecks(current, decks);
        } catch (failure) {
          decks.notStarted = Math.max(0, plan.uploads.length - decks.imported.length - decks.failed.length);
          const destinationChanged = failure instanceof DestinationChangedError;
          if (!destinationChanged) {
            console.error('Failed to import decks', failure);
          }
          outcome.legErrors.push({ leg: 'decks', ...(destinationChanged ? { destinationChanged } : {}) });
        }
      }
    }
    if (current !== run.current) {
      return;
    }
    setLeg(null);
    setResult(outcome);
    setStage('done');
  };

  const cancel = useCallback(() => {
    cancelled.current = true;
    setStopping(true);
  }, []);

  return {
    stage,
    error,
    canStoreDecks,
    storageNotice,
    retryList: !root && listing.status !== 'pending' && registered && isConnected ? request : null,
    publicPaths,
    publicConfirmed,
    confirmPublic: (checked: boolean) => setConsent(checked ? { plan, listing } : null),
    needsPublicConfirmation,
    sources,
    previews,
    lookupFailure,
    rechecking,
    recheckCards,
    scanProgress,
    selected,
    toggle,
    destination,
    setDestination,
    choice,
    setChoice,
    includeReplays,
    setIncludeReplays,
    includeCustomSets,
    setIncludeCustomSets,
    plan,
    progress,
    leg,
    stopping,
    result,
    addSources,
    start,
    cancel,
    reset,
  };
}

export type DeckMigration = ReturnType<typeof useDeckMigration>;
