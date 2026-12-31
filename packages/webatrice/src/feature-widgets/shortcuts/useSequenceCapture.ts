import { useEffect } from 'react';

import { shortcuts, useAppDispatch, useAppSelector } from '@app/store';

import { formatEvent, isModifierOnly, normalizeSequence } from './shortcutSequence';

// A recorded key that is still down must not move focus or press the button that has it.
function ignoreUntilReleased(code: string) {
  const stop = () => {
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp, true);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.code !== code) {
      return;
    }
    // A new press without a release: the release went to another window, or macOS dropped it.
    if (!event.repeat) {
      stop();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
  const onKeyUp = (event: KeyboardEvent) => {
    if (event.code === code) {
      event.preventDefault();
      stop();
    }
  };
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
}

// A notice can open over the editor while it records, and needs its own Enter and Escape.
function isEditorCovered(): boolean {
  const topDialog = [...document.querySelectorAll('[aria-modal="true"]')].at(-1);
  return topDialog != null && !topDialog.querySelector('[data-shortcut-recorder]');
}

/** Records one key combination each time the shortcut editor asks, ahead of the dialog's own Tab and Escape handling. */
export function useSequenceCapture(): void {
  const dispatch = useAppDispatch();
  const capturing = useAppSelector(shortcuts.Selectors.isCapturing);

  useEffect(() => {
    if (!capturing) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditorCovered()) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      // A repeat comes from the press that started the recording.
      if (event.repeat || isModifierOnly(event)) {
        return;
      }
      if (event.code === 'Escape') {
        dispatch(shortcuts.Actions.cancelRecording());
        return;
      }
      dispatch(shortcuts.Actions.appendCapturedSequence({ sequence: normalizeSequence(formatEvent(event)) }));
      ignoreUntilReleased(event.code);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [capturing, dispatch]);
}
