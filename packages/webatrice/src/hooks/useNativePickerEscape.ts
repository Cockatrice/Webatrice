import { useEffect } from 'react';

// A browser without :open would throw on the selector.
function isPickerOpen(target: EventTarget | null): boolean {
  return target instanceof Element
    && globalThis.CSS?.supports?.('selector(:open)') === true
    && target.matches('select:open,input:open');
}

/**
 * Leaves Escape to a native list or picker that is open. Firefox also sends the key to the page,
 * where it would close the dialog around the list or clear the board's selection.
 */
export function useNativePickerEscape() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isPickerOpen(event.target)) {
        event.stopPropagation();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, []);
}
