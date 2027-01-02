import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';

import { detailTargetKey } from '@app/services';

import type { CardKey } from '../../utils/CardRegistry/CardRegistryContext';

export interface PreviewCard {
  name: string;
  scryfallId?: string;
  imageUri?: string;
  pt?: string;
  annotation?: string;
  /**
   * The hand, battlefield or stack card this was taken from. `BoardPreviewSync` then hides, updates or drops the preview
   * with that card. Leave it out for the log, piles, reveals and card views, whose previews stay as they were shown.
   */
  source?: CardKey;
}

/** What a board card shows now: null while it is face down, undefined once it has left. */
export type BoardCardFace = Omit<PreviewCard, 'source' | 'imageUri'> | null | undefined;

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
  setFocusedCard: (card: PreviewCard | null) => void;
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
  /** Changes when the player moves the preview to another card, never when the board changes the card being shown. */
  getPreviewPick: () => number;
  getBoardSources: () => readonly CardKey[];
  updateBoardCard: (source: CardKey, face: BoardCardFace) => void;
  getBigPreviewCard: () => PreviewCard | null;
  getBigPreviewAnchor: () => PreviewAnchor | null;
  getHoverZoom: () => HoverZoom | null;
  getCardInfoRequest: () => CardInfoRequest | null;
  consumeCardInfoRequest: (request: CardInfoRequest) => void;
}

const NO_SOURCES: readonly CardKey[] = [];

const showsFace = (card: PreviewCard, face: NonNullable<BoardCardFace>) =>
  card.name === face.name && (card.scryfallId || '') === (face.scryfallId || '');

export function createCardPreviewStore(): CardPreviewStore {
  let hovered: PreviewCard | null = null;
  let focused: PreviewCard | null = null;
  let big: PreviewCard | null = null;
  let bigAnchor: PreviewAnchor | null = null;
  let hoverZoom: HoverZoom | null = null;
  let infoRequest: CardInfoRequest | null = null;
  let pick = 0;
  let sources = NO_SOURCES;
  const faceDown = new Set<CardKey>();
  const listeners = new Set<() => void>();
  const emit = () => {
    const next = [...new Set([hovered, focused, big].flatMap((card) => card?.source ?? []))];
    if (next.length !== sources.length || next.some((source, i) => source !== sources[i])) {
      sources = next;
    }
    listeners.forEach((l) => l());
  };

  const visible = (card: PreviewCard | null) => (card?.source != null && faceDown.has(card.source) ? null : card);
  const getPreviewCard = () => visible(focused) ?? visible(hovered);
  const getBigPreviewCard = () => visible(big);
  const getHoverZoom = () => (hoverZoom && visible(hoverZoom.card) ? hoverZoom : null);

  // A card the player can point at or focus is face up, whatever it was when last previewed.
  const markFaceUp = (card: PreviewCard | null) => {
    if (card?.source != null) {
      faceDown.delete(card.source);
    }
  };
  const previewKey = () => {
    const card = getPreviewCard();
    return card && detailTargetKey(card);
  };
  const choose = (change: () => void) => {
    const before = previewKey();
    change();
    if (previewKey() !== before) {
      pick += 1;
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
    updateBoardCard: (source, face) => {
      const before = [getPreviewCard(), getBigPreviewCard(), getHoverZoom()];
      const update = (card: PreviewCard | null) => {
        if (card?.source !== source || face === null) {
          return card;
        }
        return face === undefined ? null : showsFace(card, face) ? card : { ...face, source };
      };
      if (face === null) {
        faceDown.add(source);
      } else {
        faceDown.delete(source);
      }
      if (hoverZoom?.card.source === source) {
        const card = update(hoverZoom.card);
        hoverZoom = card === hoverZoom.card ? hoverZoom : card && { ...hoverZoom, card };
      }
      hovered = update(hovered);
      focused = update(focused);
      big = update(big);
      if (face === undefined || [getPreviewCard(), getBigPreviewCard(), getHoverZoom()].some((shown, i) => shown !== before[i])) {
        emit();
      }
    },
    setHoveredCard: (card, anchor) => {
      const zoom = card && anchor ? { card, anchor } : null;
      if (card !== hovered || zoom != null || hoverZoom != null) {
        choose(() => {
          markFaceUp(card);
          hovered = card;
          hoverZoom = zoom;
        });
      }
    },
    endHover: () => {
      if (hoverZoom) {
        hoverZoom = null;
        emit();
      }
    },
    setFocusedCard: (card) => {
      if (card !== focused) {
        choose(() => {
          markFaceUp(card);
          focused = card;
        });
      }
    },
    openBigPreview: (card, anchor) => {
      markFaceUp(card);
      big = card;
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
      infoRequest = { card };
      emit();
    },
    consumeCardInfoRequest: (request) => {
      if (infoRequest === request) {
        infoRequest = null;
        emit();
      }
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
      store.consumeCardInfoRequest(request);
      onRequest(request.card);
    }
  }, [request, store, onRequest]);
}
