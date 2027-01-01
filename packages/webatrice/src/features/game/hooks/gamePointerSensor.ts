import type { Activators, SensorInstance, SensorProps } from '@dnd-kit/core';

import { isModalOpen } from '@app/hooks';

export interface Coordinates {
  x: number;
  y: number;
}

export interface GamePointerSensorOptions {
  activationDistance: number;
  instances?: Set<GamePointerSensor>;
}

export interface PointerGestureData {
  activationDistance?: number;
  dragDisabled?: boolean;
  onRelease?: (event: PointerEvent) => void;
  /** Where the pointer is in the viewport. The sensor keeps this up to date. */
  pointer?: Coordinates;
}

function gestureData(props: SensorProps<GamePointerSensorOptions>): PointerGestureData | undefined {
  return props.activeNode.data.current as PointerGestureData | undefined;
}

function coordinatesOf(event: PointerEvent): Coordinates {
  return { x: event.clientX, y: event.clientY };
}

export class GamePointerSensor implements SensorInstance {
  static activators: Activators<GamePointerSensorOptions> = [
    {
      eventName: 'onPointerDown',
      handler: ({ nativeEvent }: { nativeEvent: PointerEvent }, _options, { active }) => {
        if (nativeEvent.button !== 0) {
          return false;
        }
        const seat = (active.data.current as PointerGestureData | undefined)?.activationDistance != null;
        return seat || nativeEvent.isPrimary;
      },
    },
  ];

  autoScrollEnabled: boolean;

  private activated = false;
  private readonly initial: Coordinates;
  private readonly distance: number;
  private readonly dragDisabled: boolean;
  private readonly window: Window;

  constructor(private readonly props: SensorProps<GamePointerSensorOptions>) {
    props.options.instances?.add(this);
    const event = props.event as PointerEvent;
    const data = gestureData(props);
    this.initial = coordinatesOf(event);
    this.trackPointer(this.initial);
    this.distance = data?.activationDistance ?? props.options.activationDistance;
    this.dragDisabled = !!data?.dragDisabled;
    this.autoScrollEnabled = data?.activationDistance == null;
    this.window = (event.target as Node | null)?.ownerDocument?.defaultView ?? window;
    this.window.addEventListener('pointermove', this.handleMove);
    this.window.addEventListener('pointerup', this.handleEnd);
    this.window.addEventListener('pointercancel', this.handleCancel);
    // Before the window the card came from, which would close on the same press and leave the drag running.
    this.window.addEventListener('keydown', this.handleKeydown, true);
    this.window.addEventListener('resize', this.handleCancel);
    this.window.addEventListener('dragstart', preventDefault);
  }

  dispose() {
    this.detach();
  }

  private detach() {
    this.props.options.instances?.delete(this);
    this.window.removeEventListener('pointermove', this.handleMove);
    this.window.removeEventListener('pointerup', this.handleEnd);
    this.window.removeEventListener('pointercancel', this.handleCancel);
    this.window.removeEventListener('keydown', this.handleKeydown, true);
    this.window.removeEventListener('resize', this.handleCancel);
    this.window.removeEventListener('dragstart', preventDefault);
  }

  private trackPointer(coordinates: Coordinates) {
    const data = gestureData(this.props);
    if (data) {
      data.pointer = coordinates;
    }
  }

  private handleMove = (event: PointerEvent) => {
    const coordinates = coordinatesOf(event);
    if (!this.activated) {
      const dx = Math.abs(coordinates.x - this.initial.x);
      const dy = Math.abs(coordinates.y - this.initial.y);
      if (dx <= this.distance && dy <= this.distance) {
        return;
      }
      // A click-only source still loses its click on leaving the box,
      // even if the pointer returns to its starting point before release.
      if (this.dragDisabled) {
        this.handleCancel();
        return;
      }
      this.activated = true;
      this.props.onStart(this.initial);
    }
    this.trackPointer(coordinates);
    if (event.cancelable) {
      event.preventDefault();
    }
    this.props.onMove(coordinates);
  };

  private handleEnd = (event: PointerEvent) => {
    this.detach();
    if (!this.activated) {
      this.props.onAbort(this.props.active);
      gestureData(this.props)?.onRelease?.(event);
    }
    this.props.onEnd();
  };

  private handleCancel = () => {
    this.detach();
    if (!this.activated) {
      this.props.onAbort(this.props.active);
    }
    this.props.onCancel();
  };

  private handleKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') {
      return;
    }
    // A drag uses up the press, unless a dialog opened over it.
    if (this.activated && !isModalOpen()) {
      event.preventDefault();
      event.stopPropagation();
    }
    this.handleCancel();
  };
}

function preventDefault(event: Event) {
  event.preventDefault();
}
