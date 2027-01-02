import { isFocusLost } from '../../hooks/useFocusHome';
import { useGameCardImage } from '../../hooks/useGameCardImage';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent } from 'react';

import { detailTargetKey, fetchScryfallDetail, type ScryfallDetail } from '@app/services';

import { previewOrigin, useCardInfoRequest, useCardPreview, usePreviewPick, type PreviewCard } from '../ui/CardPreviewContext';
import { useCardPreviewPopup } from '../CardPreviewPopup/useCardPreviewPopup';

export type PreviewMode = 'image' | 'text' | 'both';

const CARD_PREVIEW_MODE_STORAGE_KEY = 'webatrice.cardPreviewMode';
const CARD_PREVIEW_HIDDEN_STORAGE_KEY = 'webatrice.cardPreviewHidden';

function readPersistedHidden(): boolean {
  try {
    return window.localStorage.getItem(CARD_PREVIEW_HIDDEN_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function persistHidden(hidden: boolean): void {
  try {
    window.localStorage.setItem(CARD_PREVIEW_HIDDEN_STORAGE_KEY, hidden ? '1' : '0');
  } catch {
    return;
  }
}

function readPersistedPreviewMode(): PreviewMode {
  if (typeof window === 'undefined') {
    return 'image';
  }
  try {
    const raw = window.localStorage.getItem(CARD_PREVIEW_MODE_STORAGE_KEY);
    return raw === 'text' || raw === 'both' ? raw : 'image';
  } catch {
    return 'image';
  }
}

type NamedCard = { name: string; scryfallId?: string };
/** A card opened in place of the previewed one. */
interface Override {
  card: NamedCard;
  /** The preview pick it was opened on. Another pick replaces it. */
  pick: number;
  /** The previewed card it was reached from, which it goes away with. Null for a card the player opened by itself. */
  from: string | null;
}
// The pop-out can outlive a game and even a reload, so an id from before must never match again.
const viewPrefix = Math.random().toString(36).slice(2);
let views = 0;
const newView = () => `${viewPrefix}-${++views}`;

type DetailFetchState = 'idle' | 'loading' | 'loaded' | 'not-found';

export interface PreviewText {
  name: string;
  mana: string;
  type: string;
  oracle: string;
  flavor: string;
  pt: string | undefined;
  loyalty: string | undefined;
}

export function previewTextOf(detail: ScryfallDetail | null, activeName: string | undefined): PreviewText {
  const face =
    detail?.card_faces?.find((f) => f.name?.toLowerCase() === activeName?.toLowerCase())
    ?? detail?.card_faces?.[0];
  const power = face?.power ?? detail?.power;
  const toughness = face?.toughness ?? detail?.toughness;
  return {
    name: face?.name ?? detail?.name ?? activeName ?? '',
    mana: face?.mana_cost ?? detail?.mana_cost ?? '',
    type: face?.type_line ?? detail?.type_line ?? '',
    oracle: face?.oracle_text ?? detail?.oracle_text ?? '',
    flavor: face?.flavor_text ?? detail?.flavor_text ?? '',
    pt: power != null && toughness != null ? `${power}/${toughness}` : undefined,
    loyalty: face?.loyalty ?? detail?.loyalty,
  };
}

/**
 * Keeps focus in the pane when a new preview removes the focused link, Back or the whole description. It would otherwise
 * fall back to the battlefield, where Tab is Next Phase.
 */
function useDescriptionFocus() {
  const paneRef = useRef<HTMLElement>(null);
  const descriptionRef = useRef<HTMLDivElement>(null);
  const focusedRef = useRef<Element | null>(null);

  useLayoutEffect(() => {
    if (!focusedRef.current || focusedRef.current.isConnected) {
      return;
    }
    focusedRef.current = null;
    if (isFocusLost(document.activeElement)) {
      const home = descriptionRef.current ?? paneRef.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]');
      home?.focus({ preventScroll: true });
    }
  });

  return {
    paneRef,
    descriptionRef,
    onDescriptionFocus: (event: FocusEvent) => {
      focusedRef.current = event.target;
    },
    // React doesn't report a blur for an element it removes. Switching windows blurs the element but leaves it active.
    onDescriptionBlur: (event: FocusEvent) => {
      if (document.activeElement !== event.target) {
        focusedRef.current = null;
      }
    },
  };
}

export function useCardPreviewPane() {
  const hoveredCard = useCardPreview();
  const [mode, setMode] = useState<PreviewMode>(readPersistedPreviewMode);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    try {
      window.localStorage.setItem(CARD_PREVIEW_MODE_STORAGE_KEY, mode);
    } catch {
      return;
    }
  }, [mode]);

  const [hidden, setHidden] = useState(readPersistedHidden);
  const toggleHidden = useCallback(() => {
    setHidden((was) => {
      persistHidden(!was);
      return !was;
    });
  }, []);

  const pick = usePreviewPick();
  const origin = hoveredCard ? previewOrigin(hoveredCard) : null;
  const currentOverrides = useCallback((stack: Override[]) => {
    const isCurrent = (entry: Override) => entry.pick === pick && (entry.from === null || entry.from === origin);
    return stack.every(isCurrent) ? stack : stack.filter(isCurrent);
  }, [pick, origin]);
  const [allOverrides, setOverrides] = useState<Override[]>([]);
  // A new id for every card, name or step of history, even when it looks the same or has been shown before.
  const view = useMemo(newView, [pick, origin, allOverrides]);
  // Filtered while drawing too, so a card reached from one that was just hidden is never shown, even once.
  const overrideStack = currentOverrides(allOverrides).map((entry) => entry.card);
  const override = overrideStack.length > 0 ? overrideStack[overrideStack.length - 1] : null;
  useEffect(() => {
    setOverrides(currentOverrides);
  }, [currentOverrides]);

  const activeCard: NamedCard | null = override ?? (hoveredCard
    ? { name: hoveredCard.name, scryfallId: hoveredCard.scryfallId }
    : null);
  const previousInStack: NamedCard | null = overrideStack.length > 1
    ? overrideStack[overrideStack.length - 2]
    : overrideStack.length === 1 && hoveredCard
      ? { name: hoveredCard.name, scryfallId: hoveredCard.scryfallId }
      : null;

  const navigate = useCallback((card: NamedCard) => {
    setOverrides((all) => {
      const stack = currentOverrides(all);
      const from = stack.length > 0 ? stack[stack.length - 1].from : origin;
      return [...stack, { card, pick, from }];
    });
  }, [currentOverrides, pick, origin]);
  const back = useCallback(() => {
    setOverrides((all) => currentOverrides(all).slice(0, -1));
  }, [currentOverrides]);
  useCardInfoRequest(useCallback(
    ({ name, scryfallId }: PreviewCard) =>
      setOverrides((all) => [...currentOverrides(all), { card: { name, scryfallId }, pick, from: null }]),
    [currentOverrides, pick],
  ));

  const [fetched, setFetched] = useState<{ key: string; detail: ScryfallDetail | null } | null>(null);
  const activeKey = activeCard ? detailTargetKey(activeCard) : null;
  const needsDetail = !hidden && mode !== 'image' && activeKey !== null;
  const answer = needsDetail && fetched?.key === activeKey ? fetched : null;
  const detail = answer?.detail ?? null;
  const detailFetchState: DetailFetchState = !needsDetail ? 'idle' : !answer ? 'loading' : detail ? 'loaded' : 'not-found';
  const { descriptionRef, ...descriptionFocus } = useDescriptionFocus();
  useLayoutEffect(() => {
    if (descriptionRef.current) {
      descriptionRef.current.scrollTop = 0;
    }
  }, [activeKey, descriptionRef]);

  const popupPayload = activeCard
    ? { name: activeCard.name, scryfallId: activeCard.scryfallId, imageUri: !override ? hoveredCard?.imageUri : undefined }
    : null;
  const { isOpen: isPopupOpen, toggle: togglePopup } = useCardPreviewPopup(
    popupPayload,
    mode,
    detail,
    detailFetchState,
    view,
    navigate,
    previousInStack?.name,
    back,
  );

  useEffect(() => {
    if (!needsDetail || !activeCard) {
      return;
    }
    const controller = new AbortController();
    fetchScryfallDetail(activeCard.scryfallId, activeCard.name, controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) {
          setFetched({ key: activeKey, detail: d });
        }
      })
      .catch((e) => {
        if (controller.signal.aborted || (e as { name?: string })?.name === 'AbortError') {
          return;
        }
        setFetched({ key: activeKey, detail: null });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch only when the card identity (`activeKey`) changes
  }, [mode, activeKey, hidden]);

  const image = useGameCardImage(activeCard ? { ...activeCard, imageUri: !override ? hoveredCard?.imageUri : undefined } : null);

  return {
    mode,
    setMode,
    hidden,
    toggleHidden,
    activeCard,
    override,
    hoveredCard,
    previousInStack,
    navigate,
    back,
    detail,
    detailFetchState,
    activeKey,
    descriptionRef,
    ...descriptionFocus,
    isPopupOpen,
    togglePopup,
    imageUrl: image.src,
    onImageError: image.onError,
    text: previewTextOf(detail, activeCard?.name),
  };
}
