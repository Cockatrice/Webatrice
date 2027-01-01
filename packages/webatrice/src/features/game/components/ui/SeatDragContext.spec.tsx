import { DndContext, pointerWithin, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { act, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';

import { GamePointerSensor } from '../../hooks/gamePointerSensor';
import { isSeatDragSource, type SeatDragSource, type SeatDropPoint } from '../../hooks/seatDropPlan';
import { ActiveSeatDragProvider, SeatDragGhost, SeatDropPreview, useSeatDragSource, useSeatDropZone } from './SeatDragContext';

function DragSource({ onRender }: { onRender: () => void }) {
  onRender();
  const start = useSeatDragSource('seat-1-hand', { seatPlayerId: 1, zone: 'hand' });
  return (
    <button onPointerDown={(event) => start(event, [{ id: 'card-1' }])}>
      Card
    </button>
  );
}

function DropTargets() {
  const first = useDroppable({ id: 'first' });
  const second = useDroppable({ id: 'second' });
  return (
    <>
      <div data-drop-target="first" ref={first.setNodeRef} />
      <div data-drop-target="second" ref={second.setNodeRef} />
    </>
  );
}

function Harness({
  onRender,
  onDragMove,
  onDragEnd,
}: {
  onRender: () => void;
  onDragMove: () => void;
  onDragEnd: () => void;
}) {
  const [activeDrag, setActiveDrag] = useState<SeatDragSource | null>(null);
  return (
    <DndContext
      onDragStart={(event) => {
        const source = event.active.data.current;
        if (isSeatDragSource(source)) {
          setActiveDrag({ ...source });
        }
      }}
      onDragMove={onDragMove}
      onDragEnd={() => {
        onDragEnd();
        setActiveDrag(null);
      }}
    >
      <ActiveSeatDragProvider value={activeDrag}>
        <DragSource onRender={onRender} />
        <DropTargets />
      </ActiveSeatDragProvider>
    </DndContext>
  );
}

/** A board that scrolls and is its own drop zone, as a battlefield is. */
function ScrolledBoard({ resolve }: { resolve: (drop: SeatDropPoint) => void }) {
  const start = useSeatDragSource('seat-1-battlefield', { seatPlayerId: 1, zone: 'battlefield' });
  const dropRef = useSeatDropZone('board', {
    seatPlayerId: 1,
    priority: 1,
    resolve: (drop) => {
      resolve(drop);
      return { zone: 'graveyard' };
    },
  });
  return (
    <div data-testid="board" ref={dropRef} style={{ overflow: 'auto' }}>
      <button style={{ width: 36, height: 51 }} onPointerDown={(event) => start(event, [{ id: 'card-1' }])}>
        Card
      </button>
      <SeatDropPreview dropId="board">{(target) => target && <i data-testid="preview" />}</SeatDropPreview>
    </div>
  );
}

function ScrolledHarness({ resolve }: { resolve: (drop: SeatDropPoint) => void }) {
  const sensors = useSensors(useSensor(GamePointerSensor, { activationDistance: 0 }));
  return (
    <DndContext sensors={sensors} collisionDetection={pointerWithin}>
      <ActiveSeatDragProvider value={null}>
        <ScrolledBoard resolve={resolve} />
        <SeatDragGhost>{({ x, y }) => <output>{`${x},${y}`}</output>}</SeatDragGhost>
      </ActiveSeatDragProvider>
    </DndContext>
  );
}

/** jsdom has no layout: gives the card its box on screen. */
function placeCard(box: DOMRect) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function getTestRect() {
    return this.tagName === 'BUTTON' ? box : new DOMRect(0, 0, 600, 300);
  });
}

describe('SeatDragContext', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('places a tapped card by the corner it has upright', async () => {
    // Upright it is at 500,50. Turned about its middle it covers this box.
    placeCard(new DOMRect(492.5, 57.5, 51, 36));
    const resolve = vi.fn();
    const { getByRole } = render(<ScrolledHarness resolve={resolve} />);
    await act(async () => {
      fireEvent.pointerDown(getByRole('button'), { button: 0, clientX: 512, clientY: 70 });
    });
    await act(async () => {
      fireEvent.pointerMove(window, { clientX: 540, clientY: 75 });
    });
    expect(resolve).toHaveBeenLastCalledWith({ pointer: { x: 540, y: 75 }, cardOrigin: { x: 528, y: 55 } });
    await act(async () => {
      fireEvent.pointerUp(window, { clientX: 540, clientY: 75 });
    });
    expect(document.querySelector('output')).toBeNull();
  });

  it('holds the card where it was grabbed on a scrolled board and follows the board when it scrolls', async () => {
    placeCard(new DOMRect(500, 50, 36, 51));
    const resolve = vi.fn();
    const { getByRole, getByTestId, queryByTestId } = render(<ScrolledHarness resolve={resolve} />);
    const board = getByTestId('board');
    board.scrollLeft = 118;

    await act(async () => {
      fireEvent.pointerDown(getByRole('button'), { button: 0, clientX: 512, clientY: 70 });
    });
    for (const clientX of [540, 566]) {
      await act(async () => {
        fireEvent.pointerMove(window, { clientX, clientY: 70 });
      });
    }
    const drop = { pointer: { x: 566, y: 70 }, cardOrigin: { x: 554, y: 50 } };
    expect(document.querySelector('output')).toHaveTextContent('554,50');
    expect(getByTestId('preview')).toBeInTheDocument();
    expect(resolve).toHaveBeenLastCalledWith(drop);

    resolve.mockClear();
    board.scrollLeft = 60;
    fireEvent.scroll(board);
    expect(resolve).toHaveBeenCalledExactlyOnceWith(drop);
    expect(document.querySelector('output')).toHaveTextContent('554,50');

    await act(async () => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(document.querySelector('output')).toBeNull();
    expect(queryByTestId('preview')).toBeNull();
    resolve.mockClear();
    fireEvent.scroll(board);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('keeps pointer-move updates inside the drag layer instead of re-rendering the source seat', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function getTestRect() {
      const target = this.dataset.dropTarget;
      const left = target === 'first' ? 100 : target === 'second' ? 200 : 0;
      return new DOMRect(left, 0, 50, 50);
    });
    const onRender = vi.fn();
    const onDragMove = vi.fn();
    const onDragEnd = vi.fn();
    const { getByRole } = render(
      <Harness onRender={onRender} onDragMove={onDragMove} onDragEnd={onDragEnd} />,
    );

    fireEvent.pointerDown(getByRole('button', { name: 'Card' }), {
      button: 0,
      buttons: 1,
      clientX: 10,
      clientY: 10,
      isPrimary: true,
      pointerId: 1,
    });
    const rendersAfterActivation = onRender.mock.calls.length;

    fireEvent.pointerMove(document, { buttons: 1, clientX: 110, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(document, { buttons: 1, clientX: 210, clientY: 10, pointerId: 1 });

    expect(onDragMove).toHaveBeenCalledTimes(2);
    expect(onRender).toHaveBeenCalledTimes(rendersAfterActivation);

    fireEvent.pointerUp(document, { button: 0, clientX: 210, clientY: 10, pointerId: 1 });
    expect(onDragEnd).toHaveBeenCalledOnce();
  });
});
