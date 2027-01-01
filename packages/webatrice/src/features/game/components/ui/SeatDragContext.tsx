import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ProviderProps,
  type ReactNode,
} from 'react';
import { useDndMonitor, useDraggable, useDroppable, type DragMoveEvent } from '@dnd-kit/core';

import type { Coordinates } from '../../hooks/gamePointerSensor';
import {
  isSeatDragSource,
  isSeatDropZone,
  type SeatDragCard,
  type SeatDragSource,
  type SeatDropPoint,
  type SeatDropTarget,
  type SeatDropZone,
  type SeatZone,
} from '../../hooks/seatDropPlan';

export const SEAT_DRAG_THRESHOLD_PX = 4;

const ActiveSeatDragContext = createContext<SeatDragSource | null>(null);
type SeatDragActivator = (
  event: ReactPointerEvent<HTMLElement>,
  cards: readonly SeatDragCard[],
  onRelease: ((event: PointerEvent) => void) | undefined,
  options: SeatDragSourceOptions,
) => void;
const SeatDragActivatorContext = createContext<SeatDragActivator | null>(null);

/**
 * The corner a card is placed by. A tapped card turns about its middle, so its
 * box on screen has another corner. dnd-kit's measure can't undo a turn.
 */
function uprightCornerOf(card: HTMLElement): Coordinates {
  const box = card.getBoundingClientRect();
  const upright = getComputedStyle(card);
  const width = parseFloat(upright.width) || box.width;
  const height = parseFloat(upright.height) || box.height;
  return { x: box.left + (box.width - width) / 2, y: box.top + (box.height - height) / 2 };
}

export function ActiveSeatDragProvider({ value, children }: ProviderProps<SeatDragSource | null>) {
  const data = useRef<SeatDragSource>({
    kind: 'seat',
    seatPlayerId: 0,
    zone: 'battlefield',
    cards: [],
    activationDistance: SEAT_DRAG_THRESHOLD_PX,
  }).current;
  const { setNodeRef, listeners } = useDraggable({ id: 'active-seat-drag', data });
  const activate = useCallback<SeatDragActivator>(
    (event, cards, onRelease, options) => {
      if (options.disabled || event.button !== 0 || cards.length === 0 || !listeners) {
        return;
      }
      // Every source shares this data, so a second finger would swap the card the first one holds.
      if (data.held) {
        event.preventDefault();
        return;
      }
      const canDrag = !options.canMoveFor || cards.every((card) =>
        options.canMoveFor!(card.ownerPlayerId ?? options.seatPlayerId));
      const corner = uprightCornerOf(event.currentTarget);
      Object.assign(data, {
        seatPlayerId: options.seatPlayerId,
        zone: options.zone,
        lenderPlayerId: options.lenderPlayerId,
        cards,
        grab: { x: event.clientX - corner.x, y: event.clientY - corner.y },
        onRelease,
        // A non-draggable battlefield card still selects on release. A
        // zone view can play on release, so it must cancel on movement.
        activationDistance: canDrag || options.cancelClickOnMove ? SEAT_DRAG_THRESHOLD_PX : Number.POSITIVE_INFINITY,
        dragDisabled: !canDrag,
      });
      setNodeRef(event.currentTarget);
      listeners.onPointerDown(event);
      event.preventDefault();
    },
    [data, listeners, setNodeRef],
  );

  return (
    <ActiveSeatDragContext.Provider value={value}>
      <SeatDragActivatorContext.Provider value={activate}>
        {children}
      </SeatDragActivatorContext.Provider>
    </ActiveSeatDragContext.Provider>
  );
}

export function useActiveSeatDrag(): SeatDragSource | null {
  return useContext(ActiveSeatDragContext);
}

export interface SeatDragSourceOptions {
  seatPlayerId: number;
  zone: SeatZone;
  lenderPlayerId?: number;
  canMoveFor?: (ownerPlayerId: number) => boolean;
  disabled?: boolean;
  cancelClickOnMove?: boolean;
}

export type SeatDragStart = (
  event: ReactPointerEvent<HTMLElement>,
  cards: readonly SeatDragCard[],
  onRelease?: (event: PointerEvent) => void,
) => void;

export function useSeatDragSource(_id: string, options: SeatDragSourceOptions): SeatDragStart {
  const activate = useContext(SeatDragActivatorContext);
  return useCallback<SeatDragStart>(
    (event, cards, onRelease) => {
      if (!activate) {
        return;
      }
      activate(event, cards, onRelease, options);
    },
    [activate, options],
  );
}

export function useSeatDropZone(
  id: string,
  zone: Omit<SeatDropZone, 'kind'>,
  disabled = false,
): (element: HTMLElement | null) => void {
  const { setNodeRef } = useDroppable({ id, data: { kind: 'seat-drop', ...zone }, disabled });
  return setNodeRef;
}

export function SeatDragGhost({ children }: { children: (origin: Coordinates) => ReactNode }) {
  const [origin, setOrigin] = useState<Coordinates | null>(null);
  const follow = ({ active }: DragMoveEvent) => {
    const source = active.data.current;
    setOrigin(isSeatDragSource(source) ? seatDropPointOf(source).cardOrigin : null);
  };
  useDndMonitor({
    onDragMove: follow,
    onDragOver: follow,
    onDragEnd: () => setOrigin(null),
    onDragCancel: () => setOrigin(null),
  });
  return origin && <>{children(origin)}</>;
}

/**
 * Both points are in the viewport, like the boxes drops are resolved against.
 * dnd-kit's `delta` is not: it adds how far the panels around the target have
 * scrolled, which jumps when the card moves over a zone with other panels.
 */
export function seatDropPointOf({ pointer = { x: 0, y: 0 }, grab = { x: 0, y: 0 } }: SeatDragSource): SeatDropPoint {
  return { pointer, cardOrigin: { x: pointer.x - grab.x, y: pointer.y - grab.y } };
}

export function SeatDropPreview({
  dropId,
  children,
}: {
  dropId: string;
  children: (target: SeatDropTarget | null) => ReactNode;
}) {
  const [target, setTarget] = useState<SeatDropTarget | null>(null);
  const lastMove = useRef<DragMoveEvent | null>(null);
  const follow = useCallback((event: DragMoveEvent) => {
    lastMove.current = event;
    const zone = event.over?.data.current;
    const source = event.active.data.current;
    setTarget(
      event.over?.id === dropId && isSeatDropZone(zone) && isSeatDragSource(source)
        ? zone.resolve(seatDropPointOf(source), source)
        : null,
    );
  }, [dropId]);
  const clear = () => {
    lastMove.current = null;
    setTarget(null);
  };
  useDndMonitor({
    onDragMove: follow,
    onDragOver: follow,
    onDragEnd: clear,
    onDragCancel: clear,
  });
  // Scrolling the zone under a still pointer changes the slot, but dnd-kit
  // doesn't report it: a zone isn't one of the panels around itself.
  const hovered = target !== null;
  useEffect(() => {
    if (!hovered) {
      return;
    }
    const handleScroll = () => {
      if (lastMove.current) {
        follow(lastMove.current);
      }
    };
    window.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    return () => window.removeEventListener('scroll', handleScroll, { capture: true });
  }, [hovered, follow]);
  return <>{children(target)}</>;
}
