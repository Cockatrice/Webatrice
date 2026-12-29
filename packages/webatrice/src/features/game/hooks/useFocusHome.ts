import { useEffect, useRef } from 'react';

import { isDialogReturningFocus, isModalOpen } from '@app/hooks';

export function isFocusLost(active: Element | null): boolean {
  return active == null || active === document.body || active.matches('main');
}

/**
 * Moves focus to `home` when it would otherwise be on nothing: when the page `shown` names appears, and whenever the
 * element that had focus is removed, such as a closing dialog's button or a battlefield whose player has conceded.
 * Clicking an empty part of the page isn't a loss, so that is left alone.
 */
export function useFocusHome(shown: number | undefined, home: () => HTMLElement | null): void {
  const homeRef = useRef(home);
  homeRef.current = home;

  useEffect(() => {
    if (shown == null) {
      return undefined;
    }
    let held = document.activeElement;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const land = () => {
      // A closing dialog returns focus in an effect that can run after its buttons have gone.
      if (isDialogReturningFocus()) {
        timer = setTimeout(land);
      } else if (isFocusLost(document.activeElement) && !isModalOpen()) {
        homeRef.current()?.focus({ preventScroll: true });
      }
    };

    const onFocusIn = (event: FocusEvent) => {
      held = event.target as Element;
    };
    const onFocusOut = ({ target, relatedTarget }: FocusEvent) => {
      if (relatedTarget != null) {
        return;
      }
      // Some browsers also report this for an element being removed, while it is still in the page.
      queueMicrotask(() => {
        if (held === target && held?.isConnected && document.activeElement !== held) {
          held = null;
        }
      });
    };
    const removals = new MutationObserver(() => {
      if (held && !held.isConnected) {
        held = null;
        clearTimeout(timer);
        timer = setTimeout(land);
      }
    });
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    removals.observe(document.body, { childList: true, subtree: true });
    land();
    return () => {
      clearTimeout(timer);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      removals.disconnect();
    };
  }, [shown]);
}
