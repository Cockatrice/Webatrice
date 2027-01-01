import type { SensorProps } from '@dnd-kit/core';

import { GamePointerSensor, type GamePointerSensorOptions, type PointerGestureData } from './gamePointerSensor';

function pointer(type: string, x: number, y: number, init: PointerEventInit = {}) {
  return new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, ...init });
}

function start(
  data: PointerGestureData | undefined,
  at = { x: 100, y: 100 },
  instances?: Set<GamePointerSensor>,
  init?: PointerEventInit,
) {
  const target = document.createElement('div');
  document.body.appendChild(target);
  const event = pointer('pointerdown', at.x, at.y, init);
  Object.defineProperty(event, 'target', { value: target });
  const props = {
    active: 'card',
    activeNode: { data: { current: data } },
    event,
    options: { activationDistance: 0, instances },
    onStart: vi.fn(),
    onMove: vi.fn(),
    onEnd: vi.fn(),
    onCancel: vi.fn(),
    onAbort: vi.fn(),
    onPending: vi.fn(),
  } as unknown as SensorProps<GamePointerSensorOptions>;
  const sensor = new GamePointerSensor(props);
  return { props: props as unknown as Record<string, ReturnType<typeof vi.fn>>, sensor };
}

describe('GamePointerSensor', () => {
  it('disposes only its board sensors and forgets sensors after a normal release', () => {
    const first = new Set<GamePointerSensor>();
    const second = new Set<GamePointerSensor>();
    const onRelease = vi.fn();
    const old = start({ activationDistance: 4, onRelease }, undefined, first);
    const live = start({ activationDistance: 4 }, undefined, second);
    expect(first.size).toBe(1);
    expect(second.size).toBe(1);

    for (const sensor of first) {
      sensor.dispose();
    }
    window.dispatchEvent(pointer('pointerup', 100, 100));

    expect(old.props.onEnd).not.toHaveBeenCalled();
    expect(old.props.onCancel).not.toHaveBeenCalled();
    expect(onRelease).not.toHaveBeenCalled();
    expect(live.props.onEnd).toHaveBeenCalledTimes(1);
    expect(first.size).toBe(0);
    expect(second.size).toBe(0);
  });

  it('starts a seat drag only once the pointer leaves the four-pixel box on either axis', () => {
    const { props } = start({ activationDistance: 4 });

    window.dispatchEvent(pointer('pointermove', 104, 104));
    expect(props.onStart).not.toHaveBeenCalled();

    window.dispatchEvent(pointer('pointermove', 105, 100));
    expect(props.onStart).toHaveBeenCalledWith({ x: 100, y: 100 });
    expect(props.onMove).toHaveBeenLastCalledWith({ x: 105, y: 100 });

    window.dispatchEvent(pointer('pointerup', 105, 100));
    expect(props.onEnd).toHaveBeenCalledTimes(1);
    expect(props.onAbort).not.toHaveBeenCalled();
  });

  it('keeps the drag data on the pointer from the press, ahead of each move', () => {
    const data: PointerGestureData = { activationDistance: 4, pointer: { x: 1, y: 1 } };
    const { props } = start(data);
    expect(data.pointer).toEqual({ x: 100, y: 100 });

    const seen: unknown[] = [];
    props.onMove.mockImplementation(() => seen.push(data.pointer));
    window.dispatchEvent(pointer('pointermove', 120, 90));
    window.dispatchEvent(pointer('pointermove', 130, 80));
    window.dispatchEvent(pointer('pointerup', 130, 80));
    expect(seen).toEqual([{ x: 120, y: 90 }, { x: 130, y: 80 }]);
  });

  it('cancels a click-only source on movement without activating a drag', () => {
    const onRelease = vi.fn();
    const { props } = start({ activationDistance: 4, dragDisabled: true, onRelease });
    window.dispatchEvent(pointer('pointermove', 200, 100));
    window.dispatchEvent(pointer('pointermove', 100, 100));
    window.dispatchEvent(pointer('pointerup', 100, 100));
    expect(props.onStart).not.toHaveBeenCalled();
    expect(props.onMove).not.toHaveBeenCalled();
    expect(props.onCancel).toHaveBeenCalledTimes(1);
    expect(onRelease).not.toHaveBeenCalled();
  });

  it.each([
    ['press', 101, 'onRelease'],
    ['drag', 150, 'onEnd'],
  ] as const)('follows only the pointer that pressed during a %s', (_stage, x, settled) => {
    const onRelease = vi.fn();
    const data: PointerGestureData = { activationDistance: 4, onRelease };
    const { props } = start(data);
    window.dispatchEvent(pointer('pointermove', x, 100));
    const moves = props.onMove.mock.calls.length;

    for (const type of ['pointermove', 'pointerup', 'pointercancel']) {
      window.dispatchEvent(pointer(type, 300, 300, { pointerId: 7 }));
    }
    expect(props.onMove).toHaveBeenCalledTimes(moves);
    expect(props.onEnd).not.toHaveBeenCalled();
    expect(props.onCancel).not.toHaveBeenCalled();
    expect(onRelease).not.toHaveBeenCalled();
    expect(data.pointer).not.toEqual({ x: 300, y: 300 });

    window.dispatchEvent(pointer('pointerup', x, 100));
    expect(props.onEnd).toHaveBeenCalledTimes(1);
    expect({ onRelease, onEnd: props.onEnd }[settled]).toHaveBeenCalledTimes(1);
    expect(onRelease).toHaveBeenCalledTimes(settled === 'onRelease' ? 1 : 0);
  });

  const TOUCH = { pointerId: 2, pointerType: 'touch', isPrimary: false };
  const MOUSE = { pointerId: 1, pointerType: 'mouse', isPrimary: true };
  it.each([
    ['gives up', 'a mouse', 'the same mouse', MOUSE, MOUSE],
    ['gives up', 'a touch', 'a later finger with its id', TOUCH, TOUCH],
    ['gives up', 'a touch', 'a pen with its id', TOUCH, { ...TOUCH, pointerType: 'pen' }],
    ['gives up', 'a touch', 'a first finger', TOUCH, { ...TOUCH, pointerId: 3, isPrimary: true }],
    ['keeps', 'a touch', 'another finger', TOUCH, { ...TOUCH, pointerId: 3 }],
    ['keeps', 'a touch', 'a mouse', TOUCH, MOUSE],
    ['keeps', 'a mouse', 'a second mouse', MOUSE, { ...MOUSE, pointerId: 3 }],
  ])('%s %s when the next press is %s', (outcome, _held, _next, first, next) => {
    const { props } = start({ activationDistance: 4 }, undefined, undefined, first);
    window.dispatchEvent(pointer('pointermove', 120, 100, first));
    window.dispatchEvent(pointer('pointerdown', 0, 0, next));
    expect(props.onCancel).toHaveBeenCalledTimes(outcome === 'gives up' ? 1 : 0);
    expect(props.onEnd).not.toHaveBeenCalled();
    window.dispatchEvent(pointer('pointerup', 120, 100, first));
    expect(props.onEnd).toHaveBeenCalledTimes(outcome === 'gives up' ? 0 : 1);
  });

  it('starts a structured drag on any motion', () => {
    const { props } = start(undefined);

    window.dispatchEvent(pointer('pointermove', 100, 101));
    window.dispatchEvent(pointer('pointerup', 100, 101));

    expect(props.onStart).toHaveBeenCalledTimes(1);
  });

  it('turns a release inside the box into a click and ends without a drag', () => {
    const onRelease = vi.fn();
    const { props } = start({ activationDistance: 4, onRelease });

    window.dispatchEvent(pointer('pointermove', 103, 99));
    const up = pointer('pointerup', 103, 99, { ctrlKey: true });
    window.dispatchEvent(up);

    expect(props.onStart).not.toHaveBeenCalled();
    expect(props.onAbort).toHaveBeenCalledWith('card');
    expect(onRelease).toHaveBeenCalledWith(up);
    expect(props.onEnd).toHaveBeenCalledTimes(1);
  });

  it('cancels on Escape', () => {
    const { props } = start({ activationDistance: 4 });
    window.dispatchEvent(pointer('pointermove', 120, 100));

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(props.onCancel).toHaveBeenCalledTimes(1);
    expect(props.onEnd).not.toHaveBeenCalled();
  });

  it.each([
    ['a drag keeps Escape from', { moved: true, modal: false }, false],
    ['a press that has not moved leaves Escape to', { moved: false, modal: false }, true],
    ['a drag under a dialog leaves Escape to', { moved: true, modal: true }, true],
  ])('%s the focused window, and is cancelled either way', (_what, { moved, modal }, reached) => {
    const focused = document.body.appendChild(document.createElement('div'));
    if (modal) {
      focused.setAttribute('aria-modal', 'true');
    }
    const onKeyDown = vi.fn();
    focused.addEventListener('keydown', onKeyDown);
    const { props } = start({ activationDistance: 4 });
    if (moved) {
      window.dispatchEvent(pointer('pointermove', 120, 100));
    }

    focused.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    window.dispatchEvent(pointer('pointerup', 120, 100));
    focused.remove();

    expect(onKeyDown).toHaveBeenCalledTimes(reached ? 1 : 0);
    expect(props.onCancel).toHaveBeenCalledTimes(1);
    expect(props.onEnd).not.toHaveBeenCalled();
  });

  it('removes every window listener it added when the gesture ends', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    start({ activationDistance: 4 });
    const added = add.mock.calls.map((call) => [...call]);
    expect(added.map(([type]) => type)).toEqual(
      expect.arrayContaining(['pointermove', 'pointerup', 'pointercancel', 'keydown']),
    );

    window.dispatchEvent(pointer('pointerup', 100, 100));

    for (const call of added) {
      expect(remove).toHaveBeenCalledWith(...call);
    }
    vi.restoreAllMocks();
  });

  it('activates on the primary button; structured leaves also need the primary pointer', () => {
    const [activator] = GamePointerSensor.activators;
    const seat = { active: { data: { current: { activationDistance: 4 } } } } as never;
    const leaf = { active: { data: { current: undefined } } } as never;
    const press = (init: PointerEventInit) => ({ nativeEvent: pointer('pointerdown', 0, 0, init) });

    expect(activator.handler(press({ button: 0, isPrimary: false }), { activationDistance: 0 }, seat)).toBe(true);
    expect(activator.handler(press({ button: 2 }), { activationDistance: 0 }, seat)).toBe(false);
    expect(activator.handler(press({ button: 0, isPrimary: false }), { activationDistance: 0 }, leaf)).toBe(false);
    expect(activator.handler(press({ button: 0, isPrimary: true }), { activationDistance: 0 }, leaf)).toBe(true);
  });
});
