import { ScryfallImageSize } from '@cockatrice/datatrice';

import type { ParsedDeck } from '@app/types';
import { getScryfallUrlByExactName, getScryfallUrlById } from '../scryfall';

export interface DeckArtSource {
  bannerCard?: string;
  bannerCardProviderId?: string;
  commanderName?: string;
  commanderScryfallId?: string;
}

/** What the server's deck list says about the banner, which older servers leave out. */
export interface ListedDeckBanner {
  bannerCardName?: string;
  bannerCardProvider?: string;
}

const SCRYFALL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function deckArtSource(parsed: Pick<ParsedDeck, 'bannerCard' | 'bannerCardProviderId' | 'cards'>): DeckArtSource {
  const commander = parsed.cards.find((card) => card.isCommander);
  return {
    bannerCard: parsed.bannerCard,
    bannerCardProviderId: parsed.bannerCardProviderId,
    commanderName: commander?.name,
    commanderScryfallId: commander?.scryfallId,
  };
}

export function deckArtUrl(s: DeckArtSource | undefined): string | null {
  if (!s) {
    return null;
  }
  if (s.bannerCard && s.bannerCard.trim()) {
    if (s.bannerCardProviderId && SCRYFALL_ID.test(s.bannerCardProviderId)) {
      return getScryfallUrlById(s.bannerCardProviderId, ScryfallImageSize.ArtCrop);
    }
    return getScryfallUrlByExactName(s.bannerCard.trim(), ScryfallImageSize.ArtCrop);
  }
  if (s.commanderScryfallId) {
    return getScryfallUrlById(s.commanderScryfallId, ScryfallImageSize.ArtCrop);
  }
  if (s.commanderName && s.commanderName.trim()) {
    return getScryfallUrlByExactName(s.commanderName.trim(), ScryfallImageSize.ArtCrop);
  }
  return null;
}

/** The listed banner wins over the one in the downloaded deck. */
export function savedDeckArtUrl(listed: ListedDeckBanner, summary: DeckArtSource | undefined): string | null {
  return deckArtUrl(listed.bannerCardName
    ? { ...summary, bannerCard: listed.bannerCardName, bannerCardProviderId: listed.bannerCardProvider }
    : summary);
}
