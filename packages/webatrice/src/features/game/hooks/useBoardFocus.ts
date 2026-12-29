import { useEffect, useRef, type RefObject } from 'react';

import { isModalOpen } from '@app/hooks';

import { focusPastZone } from '../components/ui/SeatCard/useCardFocus';
import type { GameBoardLayout } from './useGameBoardLayout';
import { isFocusLost, useFocusHome } from './useFocusHome';

const BOARD_SURFACE = '[data-game-board], [data-testid="board-tray"]';
const CARD = '[data-card-id]';

interface BoardFocusArgs {
  gameId: number | undefined;
  boardRef: RefObject<HTMLElement | null>;
  layout: GameBoardLayout;
  readOnly: boolean;
}

// F6 leaves from here: anywhere on the board Tab can't leave, as it means Next Phase there.
function isBoardSurface(active: Element): active is HTMLElement {
  return active instanceof HTMLElement && active.tabIndex < 0 && active.closest(BOARD_SURFACE) != null;
}

/**
 * Puts a player who would otherwise have no focus on their own battlefield, and lets F6 and Shift+F6 leave the board or
 * a lost focus. Watchers, and players who have conceded, have no seat, so they land on the one drawn nearest them.
 */
export function useBoardFocus({ gameId, boardRef, layout, readOnly }: BoardFocusArgs): void {
  const landingId = (layout.cells.find((cell) => cell.isLocal) ?? layout.cells[0])?.playerId;
  const landingIdRef = useRef(landingId);
  landingIdRef.current = landingId;
  useFocusHome(landingId == null ? undefined : gameId, () => landing(boardRef.current, landingIdRef.current));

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
