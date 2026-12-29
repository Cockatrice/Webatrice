const EDGE = 8;
const POPOVER_GAP = 8;
const POPOVER_MIN_HEIGHT = 160;

export interface MenuRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type MenuAnchor =
  | {
    x: number;
    y: number;
    align?: 'start' | 'end';
  }
  | {
    rect: MenuRect;
    placement: 'below' | 'above' | 'right';
    align?: 'start' | 'end';
    gap?: number;
  };

interface Size {
  width: number;
  height: number;
}

const windowSize = (): Size => ({ width: window.innerWidth, height: window.innerHeight });

export function placeMenu(
  anchor: MenuAnchor,
  { width, height }: Size,
  viewport = windowSize(),
): { left: number; top: number; maxHeight: number } {
  let left: number;
  let top: number;
  const fitsRight = (x: number) => x + width <= viewport.width - EDGE;
  const fitsBelow = (y: number) => y + height <= viewport.height - EDGE;
  if ('rect' in anchor) {
    const { rect, placement } = anchor;
    if (placement === 'right') {
      left = fitsRight(rect.right) || rect.left - width < EDGE ? rect.right : rect.left - width;
      top = fitsBelow(rect.top - 4) || rect.bottom + 4 - height < EDGE ? rect.top - 4 : rect.bottom + 4 - height;
    } else {
      const gap = anchor.gap ?? 2;
      const below = rect.bottom + gap;
      const above = rect.top - gap - height;
      const goesAbove = placement === 'above' ? above >= EDGE || !fitsBelow(below) : above >= EDGE && !fitsBelow(below);
      left = anchor.align === 'end' ? rect.right - width : rect.left;
      top = goesAbove ? above : below;
    }
  } else {
    const { x, y } = anchor;
    if (anchor.align === 'end') {
      left = x - width >= EDGE || !fitsRight(x) ? x - width : x;
    } else {
      left = fitsRight(x) || x - width < EDGE ? x : x - width;
    }
    top = fitsBelow(y) || y - height < EDGE ? y : y - height;
  }
  left = Math.max(EDGE, Math.min(left, viewport.width - width - EDGE));
  top = Math.max(EDGE, Math.min(top, viewport.height - height - EDGE));
  return { left, top, maxHeight: viewport.height - top - EDGE };
}

// A popover can be taller than the window, so it shrinks to the side it opens on and scrolls.
// If its control scrolls out of the window, it stays behind at the nearest edge.
export function placePopover(
  rect: MenuRect,
  { width, height }: Size,
  align: 'start' | 'end' = 'start',
  viewport = windowSize(),
): ReturnType<typeof placeMenu> {
  const below = viewport.height - EDGE - (rect.bottom + POPOVER_GAP);
  const above = rect.top - POPOVER_GAP - EDGE;
  const opensUp = height > below && below < Math.min(above, POPOVER_MIN_HEIGHT);
  const room = Math.min(Math.max(POPOVER_MIN_HEIGHT, opensUp ? above : below), viewport.height - 2 * EDGE);
  const anchor: MenuAnchor = { rect, placement: 'below', align, gap: POPOVER_GAP };
  const position = placeMenu(anchor, { width, height: Math.min(height, room) }, viewport);
  return opensUp ? { ...position, maxHeight: room } : position;
}

// Places a popup now and whenever the page scrolls or the window changes size, until the returned function is called.
export function keepPlaced(place: () => void): () => void {
  place();
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, true);
  return () => {
    window.removeEventListener('resize', place);
    window.removeEventListener('scroll', place, true);
  };
}

// Everything outside an open dialog is inert, so a popup opened from one must join its layer.
export function popupLayer(opener: Element | null): HTMLElement {
  return opener?.closest<HTMLElement>('[data-modal-layer],.MuiModal-root') ?? document.body;
}
