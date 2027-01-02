import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';

import type { CardKey } from '../../utils/CardRegistry/CardRegistryContext';

export interface PreviewCard {
  name: string;
  scryfallId?: string;
  imageUri?: string;
  pt?: string;
  annotation?: string;
  /**
   * The hand, battlefield or stack card this was taken from. What is shown then comes from that card as it is now.
   * Leave it out for the log, piles, reveals and card views, whose previews stay as they were shown.
   */
  source?: CardKey;
}

/** What a board card shows now: null while it is hidden, undefined once it has left. */
export type BoardCardFace = Omit<PreviewCard, 'source' | 'imageUri'> | null | undefined;

/** A previewed card. A hidden one keeps only its key, so there is no name left to show by mistake. */
interface Slot {
  card: PreviewCard | null;
  source?: CardKey;
  face?: BoardCardFace;
}

/** Tells apart identical copies, and one card before and after it changes name. */
export const previewOrigin = (card: PreviewCard): string => JSON.stringify([card.source, card.scryfallId || null, card.name]);

export interface PreviewAnchor {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface HoverZoom {
  card: PreviewCard;
  anchor: PreviewAnchor;
}

export function anchorOf(element: Element): PreviewAnchor {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  return { left, top, right, bottom };
}

export interface CardPreviewActions {
  setHoveredCard: (card: PreviewCard | null, anchor?: PreviewAnchor) => void;
  endHover: () => void;
  /** `returned` when focus came back to the card without the player moving it there. */
  setFocusedCard: (card: PreviewCard | null, returned?: boolean) => void;
  /** Another window took focus from the focused card, such as the pop-out. It stays until another card is previewed. */
  keepFocusedCard: () => void;
  openBigPreview: (card: PreviewCard, anchor?: PreviewAnchor) => void;
  closeBigPreview: () => void;
  showCardInfo: (card: PreviewCard) => void;
}

export interface CardInfoRequest {
  card: PreviewCard;
}

export interface CardPreviewStore extends CardPreviewActions {
  subscribe: (listener: () => void) => () => void;
  getPreviewCard: () => PreviewCard | null;
  /** Changes when the player previews another card, never when a preview only ends or the board changes it. */
  getPreviewPick: () => number;
  getBoardSources: () => readonly CardKey[];
  /** Takes every previewed board card from the game again. */
  refreshBoardCards: () => void;
  getBigPreviewCard: () => PreviewCard | null;
  getBigPreviewAnchor: () => PreviewAnchor | null;
  getHoverZoom: () => HoverZoom | null;
  getCardInfoRequest: () => CardInfoRequest | null;
  /** Gives the card as it is now: a request can wait for the sidebar to open. */
  consumeCardInfoRequest: (request: CardInfoRequest) => PreviewCard | null;
}

const NO_SOURCES: readonly CardKey[] = [];

/** `faceOf` reads a board card from the game. Without it, previews stay as they were given. */
export function createCardPreviewStore(faceOf?: (source: CardKey) => BoardCardFace): CardPreviewStore {
  let hovered: Slot | null = null;
  let focused: Slot | null = null;
  let big: Slot | null = null;
  let bigAnchor: PreviewAnchor | null = null;
  let zoomAnchor: PreviewAnchor | null = null;
  let hoverZoom: HoverZoom | null = null;
  let pointing = false;
  let windowLeft = false;
  let infoRequest: CardInfoRequest | null = null;
  let pick = 0;
  let picked: string | null = null;
  let sources = NO_SOURCES;
  const listeners = new Set<() => void>();

  const getPreviewCard = () => focused?.card ?? hovered?.card ?? null;
  const getBigPreviewCard = () => big?.card ?? null;
  const getHoverZoom = () => {
    const card = hovered?.card;
    if (!card || !zoomAnchor) {
      hoverZoom = null;
    } else if (hoverZoom?.card !== card || hoverZoom.anchor !== zoomAnchor) {
      hoverZoom = { card, anchor: zoomAnchor };
    }
    return hoverZoom;
  };
  const shown = () => [
    getPreviewCard(), getBigPreviewCard(), getHoverZoom(), hovered?.source, focused?.source, big?.source,
  ];

  const emit = () => {
    const next = [...new Set([hovered, focused, big].flatMap((slot) => slot?.source ?? []))];
    if (next.length !== sources.length || next.some((source, i) => source !== sources[i])) {
      sources = next;
    }
    listeners.forEach((l) => l());
  };

  const fill = (card: PreviewCard | null): Slot | null => {
    if (card?.source == null || !faceOf) {
      return card?.name ? { card } : null;
    }
    const { source } = card;
    const face = faceOf(source);
    if (face === undefined) {
      return null;
    }
    const same = face && card.name === face.name && (card.scryfallId || '') === (face.scryfallId || '');
    return { source, face, card: same ? card : face && { ...face, source } };
  };
  const refill = (slot: Slot | null): Slot | null => {
    if (slot?.source == null || !faceOf) {
      return slot;
    }
    const was = slot.face;
    const face = faceOf(slot.source);
    if (!slot.card || !was || !face || was.name !== face.name || was.scryfallId !== face.scryfallId) {
      return fill({ name: '', source: slot.source });
    }
    if (was.pt === face.pt && was.annotation === face.annotation) {
      return slot;
    }
    // Only what changed: the board filled in the printed power and toughness, which the game doesn't send.
    const pt = was.pt === face.pt ? slot.card.pt : face.pt;
    const annotation = was.annotation === face.annotation ? slot.card.annotation : face.annotation;
    return { ...slot, face, card: { ...slot.card, pt, annotation } };
  };

  const change = (update: () => Slot | null, picks = true) => {
    const before = getPreviewCard();
    const card = update()?.card;
    // Not while the focused card covers a hovered one.
    const origin = card && card === getPreviewCard() ? previewOrigin(card) : null;
    // `picked` also differs when this card only showed because the focused one went away.
    if (picks && origin && (origin !== picked || origin !== (before && previewOrigin(before)))) {
      pick += 1;
      picked = origin;
    }
    emit();
  };

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getPreviewCard,
    getPreviewPick: () => pick,
    getBigPreviewCard,
    getBigPreviewAnchor: () => bigAnchor,
    getHoverZoom,
    getCardInfoRequest: () => infoRequest,
    getBoardSources: () => sources,
    refreshBoardCards: () => {
      const before = shown();
      hovered = refill(hovered);
      // Turned up later, it would come back with the pointer long gone.
      if (hovered && !hovered.card && !pointing) {
        hovered = null;
      }
      focused = refill(focused);
      big = refill(big);
      if (shown().some((value, i) => value !== before[i])) {
        emit();
      }
    },
    setHoveredCard: (card, anchor) => {
      if (card !== (hovered?.card ?? null) || (card && (anchor || windowLeft)) || zoomAnchor || (hovered && !hovered.card)) {
        change(() => {
          hovered = fill(card);
          // Focus covers a hovered card, but not from a window the player has left.
          if (card && windowLeft) {
            focused = null;
          }
          pointing = card != null;
          zoomAnchor = (card && anchor) || null;
          return hovered;
        });
      }
    },
    endHover: () => {
      pointing = false;
      const hidden = hovered != null && !hovered.card;
      if (zoomAnchor || hidden) {
        zoomAnchor = null;
        hovered = hidden ? null : hovered;
        emit();
      }
    },
    setFocusedCard: (card, returned = false) => {
      windowLeft = false;
      if (card || focused) {
        change(() => {
          focused = fill(card);
          return focused;
        }, !returned);
      }
    },
    keepFocusedCard: () => {
      windowLeft = true;
    },
    openBigPreview: (card, anchor) => {
      big = fill(card);
      bigAnchor = anchor ?? null;
      emit();
    },
    closeBigPreview: () => {
      if (big) {
        big = null;
        bigAnchor = null;
        emit();
      }
    },
    showCardInfo: (card) => {
      const now = fill(card)?.card;
      if (now) {
        infoRequest = { card: now };
        emit();
      }
    },
    consumeCardInfoRequest: (request) => {
      if (infoRequest !== request) {
        return null;
      }
      infoRequest = null;
      emit();
      return fill(request.card)?.card ?? null;
    },
  };
}

const CardPreviewContext = createContext<CardPreviewStore | null>(null);

export function CardPreviewProvider({ store, children }: { store: CardPreviewStore; children: ReactNode }) {
  return <CardPreviewContext.Provider value={store}>{children}</CardPreviewContext.Provider>;
}

const NOOP_ACTIONS: CardPreviewActions = {
  setHoveredCard: () => {},
  endHover: () => {},
  setFocusedCard: () => {},
  keepFocusedCard: () => {},
  openBigPreview: () => {},
  closeBigPreview: () => {},
  showCardInfo: () => {},
};

const noSubscription = () => () => {};
const noCard = () => null;
const noPick = () => 0;

export function useCardPreviewActions(): CardPreviewActions {
  return useContext(CardPreviewContext) ?? NOOP_ACTIONS;
}

export function useCardPreview(): PreviewCard | null {
  const store = useContext(CardPreviewContext);
  return useSyncExternalStore(store?.subscribe ?? noSubscription, store?.getPreviewCard ?? noCard);
}

export function usePreviewPick(): number {
  const store = useContext(CardPreviewContext);
  return useSyncExternalStore(store?.subscribe ?? noSubscription, store?.getPreviewPick ?? noPick);
}

export function useBigPreviewCard(): PreviewCard | null {
  const store = useContext(CardPreviewContext);
  return useSyncExternalStore(store?.subscribe ?? noSubscription, store?.getBigPreviewCard ?? noCard);
}

export function useBigPreviewAnchor(): PreviewAnchor | null {
  const store = useContext(CardPreviewContext);
  return useSyncExternalStore(store?.subscribe ?? noSubscription, store?.getBigPreviewAnchor ?? noCard);
}

export function useHoverZoom(): HoverZoom | null {
  const store = useContext(CardPreviewContext);
  return useSyncExternalStore(store?.subscribe ?? noSubscription, store?.getHoverZoom ?? noCard);
}

export function useCardInfoRequest(onRequest: (card: PreviewCard) => void): void {
  const store = useContext(CardPreviewContext);
  const request = useSyncExternalStore(store?.subscribe ?? noSubscription, store?.getCardInfoRequest ?? noCard);
  useEffect(() => {
    if (request && store) {
      const card = store.consumeCardInfoRequest(request);
      if (card) {
        onRequest(card);
      }
    }
  }, [request, store, onRequest]);
}
