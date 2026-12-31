import { useCallback, useEffect, useRef, useState } from 'react';

import { useImportSummaryText } from '@app/hooks';
import {
  cardDatabaseService,
  importCustomSetFiles,
  type CardDatabaseSummary,
  type CardSource,
  type RebuildResult,
  type UnknownSetsAnswer,
} from '@app/services';

import { isStorageFull } from './cardDataError';
import { cardUpdateService, UpdateFetchError } from './CardUpdateService';

export type OverviewAction = 'reload' | 'addCustom' | 'remove' | 'tokens' | 'spoilers' | 'checkCards';

export type OverviewSeverity = 'success' | 'info' | 'warning' | 'error';

export const OVERVIEW_MESSAGE_KEYS = {
  reloaded: 'CardDatabaseOverview.message.reloaded',
  allSetsEnabled: 'CardDatabaseOverview.message.allSetsEnabled',
  spoilersUpToDate: 'CardDatabaseOverview.message.spoilersUpToDate',
  spoilerSeasonEnded: 'CardDatabaseOverview.message.spoilerSeasonEnded',
  spoilerSeasonEndedRemoved: 'CardDatabaseOverview.message.spoilerSeasonEndedRemoved',
  cardUpdateAvailable: 'CardDatabaseOverview.message.cardUpdateAvailable',
  cardsUpToDate: 'CardDatabaseOverview.message.cardsUpToDate',
  offline: 'CardDatabaseOverview.message.offline',
  httpError: 'CardDatabaseOverview.message.httpError',
  tooLarge: 'CardDatabaseOverview.message.tooLarge',
  unreadable: 'CardDatabaseOverview.message.unreadable',
  failed: 'CardDatabaseOverview.message.failed',
  storageFull: 'CardDatabaseOverview.message.storageFull',
  storageFullPartly: 'CardDatabaseOverview.message.storageFullPartly',
} as const;

export type OverviewMessage =
  | { severity: OverviewSeverity; key: keyof typeof OVERVIEW_MESSAGE_KEYS; params?: Record<string, string | number> }
  | { severity: OverviewSeverity; text: string };

export interface CardDatabaseOverview {
  loading: boolean;
  busy: OverviewAction | null;
  sources: CardSource[];
  summary: CardDatabaseSummary | null;
  lastUpdateCheck?: string;
  message: OverviewMessage | null;
  unknownSets: string[];
  reload: () => Promise<void>;
  addCustomFiles: (files: File[]) => Promise<void>;
  removeSource: (id: string) => Promise<void>;
  updateTokens: () => Promise<void>;
  updateSpoilers: () => Promise<void>;
  checkCardDatabase: () => Promise<void>;
  answerUnknownSets: (answer: UnknownSetsAnswer) => Promise<void>;
  showUnknownSets: (codes: string[]) => void;
}

function isRebuild(outcome: OverviewMessage | RebuildResult | null): outcome is RebuildResult {
  return outcome !== null && 'summary' in outcome;
}

function errorMessage(e: unknown): OverviewMessage {
  if (e instanceof UpdateFetchError) {
    if (e.problem) {
      if (e.problem === 'unreadable') {
        console.error('Could not read a card download', e.url, e.cause instanceof Error ? e.cause.message : 'unknown reason');
      }
      return { severity: 'error', key: e.problem, params: { url: e.url } };
    }
    return e.status
      ? { severity: 'error', key: 'httpError', params: { status: e.status, url: e.url } }
      : { severity: 'error', key: 'offline', params: { url: e.url } };
  }
  console.error('Card database action failed', e);
  return { severity: 'error', key: isStorageFull(e) ? 'storageFull' : 'failed' };
}

export function useCardDatabaseOverview(): CardDatabaseOverview {
  const summaryText = useImportSummaryText();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<OverviewAction | null>(null);
  const [sources, setSources] = useState<CardSource[]>([]);
  const [summary, setSummary] = useState<CardDatabaseSummary | null>(null);
  const [lastUpdateCheck, setLastUpdateCheck] = useState<string>();
  const [message, setMessage] = useState<OverviewMessage | null>(null);
  const [unknownSets, setUnknownSets] = useState<string[]>([]);

  const refresh = useCallback(async () => {
    const [nextSources, nextSummary, nextCheck] = await Promise.all([
      cardDatabaseService.listSources(),
      cardDatabaseService.summary(),
      cardDatabaseService.getLastUpdateCheck(),
    ]);
    setSources(nextSources);
    setSummary(nextSummary);
    setLastUpdateCheck(nextCheck);
  }, []);

  useEffect(() => {
    refresh().catch((e) => setMessage(errorMessage(e))).finally(() => setLoading(false));
  }, [refresh]);

  // Set at once, unlike `busy`, so a second action can't start before the buttons are disabled.
  const running = useRef(false);
  const run = async (action: OverviewAction, work: () => Promise<OverviewMessage | RebuildResult | null>) => {
    if (running.current) {
      return;
    }
    running.current = true;
    setBusy(action);
    setMessage(null);
    try {
      const outcome = await work();
      if (isRebuild(outcome)) {
        setUnknownSets(outcome.unknownSets);
        setMessage(outcome.allNewSetsEnabled
          ? { severity: 'info', key: 'allSetsEnabled' }
          : { severity: 'success', key: 'reloaded', params: { ...outcome.summary } });
      } else {
        setMessage(outcome);
      }
      await refresh();
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      running.current = false;
      setBusy(null);
    }
  };

  return {
    loading,
    busy,
    sources,
    summary,
    lastUpdateCheck,
    message,
    unknownSets,
    reload: () => run('reload', () => cardDatabaseService.reload()),
    addCustomFiles: (files) => run('addCustom', async () => {
      const summary = await importCustomSetFiles(files);
      setUnknownSets(summary.unknownSets);
      const text = summaryText(summary, 'cardFiles');
      return {
        severity: text.severity === 'warning' ? 'warning' : 'success',
        text: [text.headline, ...text.problems].join(' '),
      };
    }),
    removeSource: (id) => run('remove', () => cardDatabaseService.removeSource(id)),
    updateTokens: () => run('tokens', () => cardUpdateService.updateTokens()),
    updateSpoilers: () => run('spoilers', async () => {
      const result = await cardUpdateService.updateSpoilers();
      switch (result.status) {
        case 'updated': return result.rebuild;
        case 'up-to-date': return { severity: 'info', key: 'spoilersUpToDate' };
        case 'season-ended': return { severity: 'info', key: result.removed ? 'spoilerSeasonEndedRemoved' : 'spoilerSeasonEnded' };
      }
    }),
    checkCardDatabase: () => run('checkCards', async () => {
      const check = await cardUpdateService.checkCardDatabase();
      return check.updateAvailable
        ? {
          severity: 'info',
          key: 'cardUpdateAvailable',
          params: { latest: check.latestVersion, installed: check.installedVersion ?? '—' },
        }
        : { severity: 'success', key: 'cardsUpToDate', params: { version: check.latestVersion } };
    }),
    answerUnknownSets: async (answer) => {
      try {
        await cardDatabaseService.resolveUnknownSets(answer);
        setUnknownSets([]);
      } catch (e) {
        const message = errorMessage(e);
        // This answer takes two writes, so the sets can be enabled without the setting. The others take one.
        setMessage(answer === 'enable-always' && 'key' in message && message.key === 'storageFull'
          ? { ...message, key: 'storageFullPartly' } : message);
      }
    },
    showUnknownSets: setUnknownSets,
  };
}
