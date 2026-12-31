import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { fetchAllPrintings, lookupCard, ScryfallRateLimitError, type PrintingSummary } from '@app/services';

import { emptyPriceLookup, fetchPricesForCards, type PriceLookup } from '../pricing';

export interface CardPrintings {
  canonicalName?: string;
  printings: PrintingSummary[];
  loading: boolean;
  error: string | null;
  prices: PriceLookup;
}

const NO_PRINTINGS: PrintingSummary[] = [];
const NO_PRICES = emptyPriceLookup();

export function useCardPrintings(cardName: string | undefined): CardPrintings {
  const { t } = useTranslation();
  const [printings, setPrintings] = useState<PrintingSummary[]>([]);
  const [canonicalName, setCanonicalName] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prices, setPrices] = useState<PriceLookup>(() => emptyPriceLookup());
  const [loadedName, setLoadedName] = useState<string>();

  useEffect(() => {
    setLoadedName(cardName);
    setPrintings([]);
    setCanonicalName(undefined);
    setPrices(emptyPriceLookup());
    setError(null);
    setLoading(cardName !== undefined);
    if (cardName === undefined) {
      return;
    }
    const controller = new AbortController();
    (async () => {
      try {
        const scryfall = await fetchAllPrintings(cardName, controller.signal);
        if (controller.signal.aborted) {
          return;
        }
        let resolved: PrintingSummary[];
        if (scryfall.length > 0) {
          resolved = scryfall;
          setCanonicalName(scryfall[0].name ?? cardName);
        } else {
          const local = await lookupCard(cardName, controller.signal);
          if (controller.signal.aborted) {
            return;
          }
          // The services report a network or server failure as no result. Only notFound means Scryfall answered.
          if (!local.found && !local.notFound) {
            setError(t('PrintingPicker.loadFailed'));
            setLoading(false);
            return;
          }
          resolved = local.printings;
          setCanonicalName(local.name);
        }
        setPrintings(resolved);
        setLoading(false);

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
        setError(t(e instanceof ScryfallRateLimitError ? 'PrintingPicker.rateLimited' : 'PrintingPicker.loadFailed'));
        setLoading(false);
      }
    })();
    return () => {
      controller.abort();
    };
  }, [cardName, t]);

  // The first render for another card still holds the previous card's result.
  if (loadedName !== cardName) {
    return { printings: NO_PRINTINGS, loading: cardName !== undefined, error: null, prices: NO_PRICES };
  }
  return { printings, canonicalName, loading, error, prices };
}
