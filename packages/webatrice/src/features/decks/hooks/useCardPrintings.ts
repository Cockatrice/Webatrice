import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  fetchAllPrintings, lookupCard, lookupLocalCards, scryfallFailure, type LookupFailure, type PrintingSummary,
} from '@app/services';

import { emptyPriceLookup, fetchPricesForCards, type PriceLookup } from '../pricing';

export interface CardPrintings {
  canonicalName?: string;
  /** Can hold some printings while others are still loading, or after `error`. */
  printings: PrintingSummary[];
  loading: boolean;
  error: string | null;
  prices: PriceLookup;
  retry: () => void;
}

const NO_PRINTINGS: PrintingSummary[] = [];
const NO_PRICES = emptyPriceLookup();

const EMPTY_KEYS = {
  failed: 'PrintingPicker.loadFailed',
  rateLimited: 'PrintingPicker.rateLimited',
} as const;

const INCOMPLETE_KEYS = {
  failed: 'PrintingPicker.incomplete',
  rateLimited: 'PrintingPicker.incompleteRateLimited',
} as const;

function isSamePrinting(a: PrintingSummary, b: PrintingSummary): boolean {
  return a.scryfallId && b.scryfallId
    ? a.scryfallId === b.scryfallId
    : a.set?.toLowerCase() === b.set?.toLowerCase() && a.collectorNumber === b.collectorNumber;
}

export function useCardPrintings(cardName: string | undefined): CardPrintings {
  const { t } = useTranslation();
  const [printings, setPrintings] = useState<PrintingSummary[]>([]);
  const [canonicalName, setCanonicalName] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<LookupFailure | null>(null);
  const [prices, setPrices] = useState<PriceLookup>(() => emptyPriceLookup());
  const [loadedName, setLoadedName] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const shown = useRef<{ name?: string; printings: PrintingSummary[] }>({ printings: NO_PRINTINGS });
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    setLoadedName(cardName);
    setFailure(null);
    setLoading(cardName !== undefined);
    // A retry keeps the printings already on screen.
    if (cardName === undefined || shown.current.name !== cardName) {
      shown.current = { name: cardName, printings: NO_PRINTINGS };
      setPrintings(NO_PRINTINGS);
      setCanonicalName(undefined);
      setPrices(emptyPriceLookup());
    }
    if (cardName === undefined) {
      return;
    }
    const controller = new AbortController();
    const show = (next: PrintingSummary[], name = next[0]?.name ?? cardName) => {
      shown.current = { name: cardName, printings: next };
      setPrintings(next);
      setCanonicalName(name);
    };
    const showProgress = (partial: PrintingSummary[]) => {
      if (!controller.signal.aborted && partial.length > shown.current.printings.length) {
        show(partial);
      }
    };
    (async () => {
      try {
        let problem: LookupFailure | undefined;
        try {
          const all = await fetchAllPrintings(cardName, controller.signal, showProgress);
          if (controller.signal.aborted) {
            return;
          }
          if (all.length > 0) {
            show(all);
          } else {
            const known = await lookupCard(cardName, controller.signal);
            if (controller.signal.aborted) {
              return;
            }
            problem = known.failure;
            show(known.printings, known.name);
          }
        } catch (e) {
          if (controller.signal.aborted) {
            return;
          }
          console.error('Failed to load printings', e);
          problem = scryfallFailure(e);
          // Add what this browser knows to the pages that did arrive.
          const local = (await lookupLocalCards([cardName], controller.signal)).get(cardName);
          if (controller.signal.aborted) {
            return;
          }
          const loaded = shown.current.printings;
          const extra = local?.printings.filter((printing) => !loaded.some((other) => isSamePrinting(printing, other))) ?? [];
          if (local?.found && (extra.length || !loaded.length)) {
            show([...loaded, ...extra], loaded[0]?.name ?? local.name);
          }
        }
        setFailure(problem ?? null);
        setLoading(false);

        const resolved = shown.current.printings;
        const cards = resolved
          .filter((p) => p.scryfallId)
          .map((p) => ({ scryfallId: p.scryfallId!, name: cardName }));
        if (cards.length > 0) {
          fetchPricesForCards(cards, (partial) => {
            if (controller.signal.aborted) {
              return;
            }
            setPrices(partial);
          })
            .then((lookup) => {
              if (controller.signal.aborted) {
                return;
              }
              setPrices(lookup);
            })
            .catch(() => {});
        }
      } catch (e) {
        if (controller.signal.aborted) {
          return;
        }
        console.error('Failed to load printings', e);
        setFailure('failed');
        setLoading(false);
      }
    })();
    return () => {
      controller.abort();
    };
  }, [cardName, attempt]);

  // The first render for another card still holds the previous card's result.
  if (loadedName !== cardName) {
    return { printings: NO_PRINTINGS, loading: cardName !== undefined, error: null, prices: NO_PRICES, retry };
  }
  const error = failure && t(printings.length > 0 ? INCOMPLETE_KEYS[failure] : EMPTY_KEYS[failure]);
  return { printings, canonicalName, loading, error, prices, retry };
}
