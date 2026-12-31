import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

interface Place {
  scrollTop: number;
  /** The scroll position that showed the newest line. */
  end: number;
  /** The lines in view, each with its distance from the first line of the log. */
  lines: { row: Element; top: number }[];
  newest: Element | null;
  /** The height of the older lines shown above the ones in `messages`. */
  extra: number;
}

const NOWHERE: Place = { scrollTop: -1, end: 0, lines: [], newest: null, extra: 0 };

export interface UseLogScrollArgs {
  /** The scrolling element. Its only child holds the lines. */
  listRef: RefObject<HTMLDivElement | null>;
  messages: readonly unknown[];
  visible: boolean;
}

function placeOf(list: Element, messageCount: number): Place {
  const content = list.firstElementChild;
  const rows = content?.children;
  const oldest = rows?.[rows.length - messageCount];
  return {
    scrollTop: list.scrollTop,
    end: list.scrollHeight - list.clientHeight,
    lines: linesInView(list),
    newest: content?.lastElementChild ?? null,
    extra: content && oldest ? oldest.getBoundingClientRect().top - content.getBoundingClientRect().top : 0,
  };
}

function linesInView(list: Element): Place['lines'] {
  const content = list.firstElementChild;
  if (!content) {
    return [];
  }
  const view = list.getBoundingClientRect();
  const origin = content.getBoundingClientRect().top;
  const rows = content.children;
  let first = 0;
  for (let end = rows.length; first < end;) {
    const middle = (first + end) >> 1;
    if (rows[middle].getBoundingClientRect().bottom > view.top) {
      end = middle;
    } else {
      first = middle + 1;
    }
  }
  const lines: Place['lines'] = [];
  for (let i = first; i < rows.length; i++) {
    const { top } = rows[i].getBoundingClientRect();
    if (top >= view.bottom) {
      break;
    }
    lines.push({ row: rows[i], top: top - origin });
  }
  return lines;
}

/**
 * Follows the newest line, or holds the player's place once they scroll up, while lines arrive, drop off and rewrap.
 * The log turns the browser's scroll anchoring off: not every browser has it, and it passes for the player's own scroll.
 */
export function useLogScroll({ listRef, messages, visible }: UseLogScrollArgs): () => void {
  const followingRef = useRef(true);
  const followedTopRef = useRef(0);
  const placeRef = useRef(NOWHERE);
  const messageCountRef = useRef(messages.length);

  const handleScroll = useCallback(() => {
    const list = listRef.current;
    if (!list) {
      return;
    }
    // Lines that grew also leave the newest one out of view. Only a move up is the player's.
    if (list.scrollTop + list.clientHeight >= list.scrollHeight - 2) {
      followingRef.current = true;
      followedTopRef.current = list.scrollTop;
    } else if (list.scrollTop < followedTopRef.current) {
      followingRef.current = false;
    }
    if (followingRef.current) {
      placeRef.current = NOWHERE;
    } else if (list.scrollTop !== placeRef.current.scrollTop) {
      // The event for an earlier move can also arrive after the lines have rewrapped, when their places mean nothing yet.
      placeRef.current = placeOf(list, messageCountRef.current);
    }
  }, [listRef]);

  const settle = useCallback(() => {
    const list = listRef.current;
    if (!list || list.clientHeight === 0) {
      return;
    }
    const { scrollTop, end, lines, newest, extra } = placeRef.current;
    // The player may have scrolled back to the end without the browser having reported it yet.
    const returned = list.scrollTop !== scrollTop && list.scrollTop >= end - 2;
    if (followingRef.current || returned) {
      list.scrollTop = list.scrollHeight;
    } else {
      const held = lines.find(({ row }) => row.isConnected);
      const origin = list.firstElementChild?.getBoundingClientRect().top ?? 0;
      const moved = held ? held.row.getBoundingClientRect().top - origin - held.top : 0;
      if (!held) {
        // With the newest line still here, the ones in view have dropped off and the oldest left are the nearest.
        // Without it, a replay has gone back and drawn its log again, mostly with the same lines in the same places.
        list.scrollTop = newest?.isConnected ? 0 : scrollTop - extra;
      } else if (moved !== 0) {
        // A shorter log may already have pulled the scroll position back to its end.
        const clamped = scrollTop > list.scrollHeight - list.clientHeight;
        list.scrollTop = (clamped ? scrollTop : list.scrollTop) + moved;
      }
      placeRef.current = placeOf(list, messageCountRef.current);
    }
    handleScroll();
  }, [listRef, handleScroll]);

  // A layout effect, so no scroll event can land between a new line and this.
  // Keyed on the array, as a full log's length never changes.
  useLayoutEffect(() => {
    messageCountRef.current = messages.length;
    if (visible) {
      settle();
    }
  }, [messages, settle, visible]);

  // The log changes size with the window and sidebar, its content also with the text size.
  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver(settle);
    observer.observe(list);
    if (list.firstElementChild) {
      observer.observe(list.firstElementChild);
    }
    return () => observer.disconnect();
  }, [listRef, settle]);

  return handleScroll;
}
