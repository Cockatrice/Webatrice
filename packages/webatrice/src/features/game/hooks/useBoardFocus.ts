import { useEffect, useRef, type RefObject } from 'react';

import { isModalOpen } from '@app/feature-widgets/shortcuts';

import { focusPastZone } from '../components/ui/SeatCard/useCardFocus';
import type { GameBoardLayout } from './useGameBoardLayout';

const BOARD_SURFACE = '[data-game-board], [data-testid="board-tray"]';
const CARD = '[data-card-id]';

interface BoardFocusArgs {
  gameId: number | undefined;
  boardRef: RefObject<HTMLElement | null>;
  layout: GameBoardLayout;
  readOnly: boolean;
}

function isFocusLost(active: Element | null): boolean {
  return active == null || active === document.body || active.matches('main');
}

// F6 leaves from here: anywhere on the board Tab can't leave, as it means Next Phase there.
function isBoardSurface(active: Element): active is HTMLElement {
  return active instanceof HTMLElement && active.tabIndex < 0 && active.closest(BOARD_SURFACE) != null;
}

/**
 * Puts a player who would otherwise have no focus on their own battlefield when the board appears, and lets F6 and
 * Shift+F6 leave the board or a lost focus. Watchers have no seat, so they land on the one drawn nearest them.
 */
export function useBoardFocus({ gameId, boardRef, layout, readOnly }: BoardFocusArgs): void {
  const landingId = (layout.cells.find((cell) => cell.isLocal) ?? layout.cells[0])?.playerId;
  const landingIdRef = useRef(landingId);
  landingIdRef.current = landingId;
  const shownGameId = landingId == null ? undefined : gameId;
  const lastShownGameId = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (shownGameId == null) {
      return;
    }
    const switched = lastShownGameId.current != null && lastShownGameId.current !== shownGameId;
    lastShownGameId.current = shownGameId;
    const active = document.activeElement;
    // One game's tab to another keeps the page mounted, so focus is still on the tab or on the previous game's cards.
    const leftBehind = switched && active?.closest(`nav, ${BOARD_SURFACE}`) != null;
    if ((isFocusLost(active) || leftBehind) && !isModalOpen()) {
      landing(boardRef.current, landingIdRef.current)?.focus({ preventScroll: true });
    }
  }, [shownGameId, boardRef]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || isModalOpen()) {
        return;
      }
      const active = document.activeElement;
      if (event.key === 'F6') {
        const from = active == null || isFocusLost(active)
          ? landing(boardRef.current, landingIdRef.current)
          : isBoardSurface(active) ? active : null;
        if (from) {
          event.preventDefault();
          focusPastZone(from, event.shiftKey);
        }
        return;
      }
      // The battlefield's description promises that arrows move between its cards. After a click they still scroll it,
      // and in a replay they skip through the recording.
      if (!readOnly && event.key.startsWith('Arrow') && !event.shiftKey && active?.matches('[data-battlefield-owner]:focus-visible')) {
        const card = active.querySelector<HTMLElement>(`${CARD}[tabindex="0"]`);
        if (card) {
          event.preventDefault();
          card.focus();
        }
      }
    };
    // Ahead of the shortcuts, as F6 and the arrows are on a card.
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [boardRef, readOnly]);
}

function landing(board: HTMLElement | null, playerId: number | undefined): HTMLElement | null {
  return board?.querySelector<HTMLElement>(`[data-battlefield-owner="${playerId}"]`) ?? null;
}
