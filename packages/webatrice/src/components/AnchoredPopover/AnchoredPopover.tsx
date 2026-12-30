import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal, flushSync } from 'react-dom';

import { cx } from '@app/utils';

import { tabbableElements } from '../../hooks/useDialogFocus';
import { keepPlaced, placePopover, popupLayer } from './placement';

export type PopoverAnchor = RefObject<HTMLElement | null> | HTMLElement | (() => HTMLElement | null) | null;

export interface AnchoredPopoverProps {
  anchor: PopoverAnchor;
  fallback?: HTMLElement | null;
  focusFallback?: HTMLElement | null;
  layoutKey?: unknown;
  /** Names a panel that takes focus. A list labels itself and leaves focus on its field. */
  label?: string;
  onClose: () => void;
  /** Called when the popover opens or changes size, but not when the player scrolls it. */
  onResize?: () => void;
  align?: 'start' | 'end';
  className?: string;
  children: ReactNode;
}

const FOCUSABLE = 'input, select, textarea, button, [href], [tabindex]:not([tabindex="-1"])';

export function resolveAnchor(anchor: PopoverAnchor): HTMLElement | null {
  if (!anchor) {
    return null;
  }
  if (typeof anchor === 'function') {
    return anchor();
  }
  const element = 'current' in anchor ? anchor.current : anchor;
  return element?.isConnected ? element : null;
}

function focusTarget(
  anchor: HTMLElement | null,
  fallback: HTMLElement | null | undefined,
  focusFallback: HTMLElement | null | undefined,
): HTMLElement | null {
  if (anchor && !(anchor as HTMLButtonElement).disabled) {
    return anchor;
  }
  const row = anchor?.closest<HTMLElement>('[tabindex]');
  if (row) {
    return row;
  }
  if (focusFallback?.isConnected) {
    return focusFallback;
  }
  return fallback?.matches(FOCUSABLE) ? fallback : fallback?.querySelector<HTMLElement>(FOCUSABLE) ?? null;
}

export function AnchoredPopover({
  anchor,
  fallback,
  focusFallback,
  layoutKey,
  label,
  onClose,
  onResize,
  align = 'start',
  className,
  children,
}: AnchoredPopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [layer] = useState(() => popupLayer(resolveAnchor(anchor)));
  const inDialog = layer !== document.body;
  const latest = useRef({ onClose, onResize, anchor, fallback, focusFallback });
  const restoreFocus = useRef(true);
  useEffect(() => {
    latest.current = { onClose, onResize, anchor, fallback, focusFallback };
  });

  useLayoutEffect(() => {
    let size = '';
    const place = () => {
      const target = resolveAnchor(anchor) ?? fallback ?? null;
      const panel = ref.current;
      if (!target || !panel) {
        latest.current.onClose();
        return;
      }
      const rect = target.getBoundingClientRect();
      panel.style.setProperty('--anchor-width', `${rect.width}px`);
      const { left, top, maxHeight } = placePopover(rect, { width: panel.offsetWidth, height: panel.scrollHeight }, align);
      Object.assign(panel.style, { left: `${left}px`, top: `${top}px`, maxHeight: `${maxHeight}px` });
      const nextSize = `${panel.offsetWidth}x${panel.offsetHeight}`;
      if (size !== nextSize) {
        size = nextSize;
        latest.current.onResize?.();
      }
    };
    return keepPlaced(place);
  }, [anchor, fallback, align, layoutKey]);

  useEffect(() => {
    const panel = ref.current;
    const first = panel?.querySelector<HTMLElement>('[data-autofocus]') ?? panel?.querySelector<HTMLElement>(FOCUSABLE);
    // Only a labelled panel has a tabindex. Focusing a list would close it, because its field would lose focus.
    const target = first ?? (panel?.hasAttribute('tabindex') ? panel : null);
    target?.focus();
  }, []);

  useEffect(() => {
    if (inDialog) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || resolveAnchor(latest.current.anchor)?.contains(target)) {
        return;
      }
      restoreFocus.current = false;
      latest.current.onClose();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [inDialog]);

  useLayoutEffect(() => {
    const panel = ref.current;
    return () => {
      const active = document.activeElement;
      if (!restoreFocus.current || (active && active !== document.body && !panel?.contains(active))) {
        return;
      }
      const { anchor: lastAnchor, fallback: lastFallback, focusFallback: lastFocusFallback } = latest.current;
      focusTarget(resolveAnchor(lastAnchor), lastFallback, lastFocusFallback)?.focus();
    };
  }, []);

  return createPortal(
    <>
      {/* Takes the outside press, which would otherwise reach the dialog's backdrop and close the dialog too. */}
      {inDialog && <div className="fixed inset-0 z-[1200]" onMouseDown={(event) => event.preventDefault()} onClick={onClose} />}
      <div
        ref={ref}
        role={label && 'dialog'}
        aria-label={label}
        tabIndex={label ? -1 : undefined}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            event.preventDefault();
            onClose();
          }
          // The panel sits at the end of the page, so tabbing out of it carries on from the control that opened it.
          // Closing at once moves focus back there before the browser acts on the key.
          if (event.key === 'Tab') {
            const panel = event.currentTarget;
            const stops = tabbableElements(panel);
            const active = document.activeElement;
            if (event.shiftKey && (active === panel || active === stops[0])) {
              event.preventDefault();
              flushSync(onClose);
            } else if (!event.shiftKey && active === (stops.at(-1) ?? panel)) {
              flushSync(onClose);
            }
          }
        }}
        onBlur={(event) => {
          const next = event.relatedTarget as Node | null;
          if (next && !ref.current?.contains(next) && !resolveAnchor(anchor)?.contains(next)) {
            restoreFocus.current = false;
            onClose();
          }
        }}
        className={cx(
          'fixed z-[1200] max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-ui-lg border border-border-subtle',
          'bg-bg-surface text-text-primary shadow-pop focus:outline-hidden',
          className,
        )}
      >
        {children}
      </div>
    </>,
    layer,
  );
}
