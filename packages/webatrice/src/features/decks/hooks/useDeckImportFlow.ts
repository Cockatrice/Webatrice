import { useEffect, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import { useUnloadRisk } from '@app/hooks';
import type { LookupFailure } from '@app/services';
import type { ParsedDeck } from '@app/types';

import {
  buildImportedDeckCod,
  countResolvedRows,
  importFailure,
  recheckImportRows,
  resolveImportEntries,
  resolvedImportColorIdentity,
  summarizeImportRows,
  type ResolvedImportRow,
} from '../deckImport';
import { extraZoneSummary, isDeckFileName, listToParsedDeck, readDeckFile } from '../deckFiles';
import { exceedsDeckStorageLimit } from '../deckStorageSize';
import { parseDecklist } from '../decklistParser';

export type ImportPhase = 'input' | 'resolving' | 'review' | 'importing';

export type DeckImportHandler = (xml: string, colorIdentity: string, onFailure: (message: string) => void) => boolean | 'blocked' | void;

export interface DeckImportFlow {
  phase: ImportPhase;
  name: string;
  setName: (name: string) => void;
  format: string;
  setFormat: (format: string) => void;
  text: string;
  setText: (text: string) => void;
  error: string | null;
  resolved: ResolvedImportRow[];
  ignored: string[];
  matchedCount: number;
  missingCount: number;
  uncheckedCount: number;
  /** Matched cards whose chosen printing couldn't be checked. */
  uncheckedPrintingCount: number;
  /** Why some cards or printings couldn't be checked, or null when all of them got an answer. */
  lookupFailure: LookupFailure | null;
  rechecking: boolean;
  recheck: () => Promise<void>;
  totalCount: number;
  extraZones: Array<{ zone: string; count: number }>;
  fileName: string | null;
  fileInputRef: RefObject<HTMLInputElement | null>;
  pickFile: (file: File | null) => void;
  resolve: () => Promise<void>;
  backToInput: () => void;
  confirm: () => void;
}

export function useDeckImportFlow(open: boolean, onImport: DeckImportHandler, initialText = ''): DeckImportFlow {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [format, setFormatState] = useState('');
  const [formatTouched, setFormatTouched] = useState(false);
  const [text, setText] = useState(initialText);
  const [phase, setPhase] = useState<ImportPhase>('input');
  const [deck, setDeck] = useState<ParsedDeck | null>(null);
  const [resolved, setResolved] = useState<ResolvedImportRow[]>([]);
  const [ignored, setIgnored] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [rechecking, setRechecking] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const sending = useRef(false);
  const reviewedXml = useRef<string | null>(null);
  useUnloadRisk(open && (text.trim() !== '' || phase !== 'input'));

  const resetFileInput = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    if (!open) {
      return;
    }
    generation.current += 1;
    sending.current = false;
    setName('');
    setFormatState('');
    setFormatTouched(false);
    setText(initialText);
    setPhase('input');
    setDeck(null);
    setResolved([]);
    setIgnored([]);
    setError(null);
    setRechecking(false);
    setFileName(null);
    resetFileInput();
  }, [open, initialText]);

  const setFormat = (next: string) => {
    setFormatTouched(true);
    setFormatState(next);
  };

  const review = async (next: ParsedDeck, skipped: string[]) => {
    const run = ++generation.current;
    reviewedXml.current = null;
    setPhase('resolving');
    setDeck(next);
    setIgnored(skipped);
    setName((current) => current.trim() ? current : next.name);
    if (!formatTouched) {
      setFormatState(next.format);
    }
    try {
      const rows = await resolveImportEntries(next.cards);
      if (run !== generation.current) {
        return;
      }
      setResolved(rows);
      setPhase('review');
    } catch (e) {
      if (run !== generation.current) {
        return;
      }
      setPhase('input');
      console.error('Failed to look up the imported cards', e);
      setError(t('DeckImport.error.resolveFailed'));
    }
  };

  const recheck = async () => {
    if (phase !== 'review' || rechecking) {
      return;
    }
    const run = ++generation.current;
    setRechecking(true);
    try {
      const rows = await recheckImportRows(resolved);
      if (run === generation.current) {
        reviewedXml.current = null;
        setResolved(rows);
      }
    } catch (e) {
      // The rows still say which cards weren't checked.
      console.error('Failed to look up the imported cards again', e);
    } finally {
      if (run === generation.current) {
        setRechecking(false);
      }
    }
  };

  const pickFile = (picked: File | null) => {
    setError(null);
    resetFileInput();
    if (!picked) {
      return;
    }
    if (!isDeckFileName(picked.name)) {
      setError(t('DeckImport.error.notDeckFile', { name: picked.name }));
      return;
    }
    // An earlier file read must not replace a newer import after the user reviews it.
    const run = ++generation.current;
    const reader = new FileReader();
    reader.onload = () => {
      if (run !== generation.current) {
        return;
      }
      const content = typeof reader.result === 'string' ? reader.result : '';
      const { deck: parsed, ignored: skipped } = readDeckFile(picked.name, content);
      if (parsed.cards.length === 0) {
        setError(t('DeckImport.error.noCardsInFile', { name: picked.name }));
        return;
      }
      setFileName(picked.name);
      void review(parsed, skipped);
    };
    reader.onerror = () => {
      if (run === generation.current) {
        setError(t('DeckImport.error.readFailed'));
      }
    };
    reader.readAsText(picked);
  };

  const resolve = async () => {
    setError(null);
    const list = parseDecklist(text);
    if (list.entries.length === 0) {
      setError(t('DeckImport.error.noCards'));
      return;
    }
    setFileName(null);
    await review(listToParsedDeck(list, ''), list.ignored);
  };

  const backToInput = () => {
    generation.current += 1;
    setRechecking(false);
    setError(null);
    setPhase('input');
    setFileName(null);
    setDeck(null);
  };

  const confirm = () => {
    if (!deck || phase !== 'review' || sending.current) {
      return;
    }
    // Serialization updates the timestamp. Retry the same bytes until the user reviews new input.
    const xml = reviewedXml.current ?? buildImportedDeckCod(deck, resolved, { name, format, t });
    if (exceedsDeckStorageLimit(xml)) {
      setError(t('DeckStorageSize.import'));
      return;
    }
    reviewedXml.current = xml;
    generation.current += 1;
    setRechecking(false);
    setError(null);
    setPhase('importing');
    sending.current = true;
    const sent = onImport(xml, resolvedImportColorIdentity(resolved), (message) => {
      sending.current = false;
      setError(message);
      setPhase('review');
    });
    if (sent === false || sent === 'blocked') {
      sending.current = false;
      setPhase('review');
      if (sent === false) {
        setError(t('DeckImport.error.notConnected'));
      }
    }
  };

  const { matched, missing, unchecked, uncheckedPrintings } = countResolvedRows(resolved);

  return {
    phase,
    name,
    setName,
    format,
    setFormat,
    text,
    setText,
    error,
    resolved,
    ignored,
    matchedCount: matched,
    missingCount: missing,
    uncheckedCount: unchecked,
    uncheckedPrintingCount: uncheckedPrintings,
    lookupFailure: importFailure(resolved),
    rechecking,
    recheck,
    totalCount: summarizeImportRows(resolved).total,
    extraZones: extraZoneSummary(deck?.extraZonesXml),
    fileName,
    fileInputRef,
    pickFile,
    resolve,
    backToInput,
    confirm,
  };
}
