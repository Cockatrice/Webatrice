import { CaseReducer, PayloadAction } from '@reduxjs/toolkit';

import { ShortcutsState } from './shortcuts.interfaces';

export const recordingReducers = {
  // An action without a binding records straight away. Otherwise its bindings come first, so one can be removed.
  startRecording: ((state, action) => {
    const { actionId, defaultSequences } = action.payload;
    state.recordingActionId = actionId;
    state.recordingSequences = [...(state.overrides[actionId] ?? defaultSequences)];
    state.capturing = state.recordingSequences.length === 0;
  }) as CaseReducer<ShortcutsState, PayloadAction<{ actionId: string; defaultSequences: string[] }>>,

  captureSequence: ((state) => {
    state.capturing = state.recordingActionId !== null;
  }) as CaseReducer<ShortcutsState>,

  cancelRecording: ((state) => {
    state.recordingActionId = null;
    state.recordingSequences = [];
    state.capturing = false;
  }) as CaseReducer<ShortcutsState>,

  // Append a captured sequence to the in-progress recording and stop capturing. De-dupe by string equality —
  // the caller normalizes sequences before appending.
  appendCapturedSequence: ((state, action) => {
    if (!state.capturing) {
      return;
    }
    state.capturing = false;
    if (!state.recordingSequences.includes(action.payload.sequence)) {
      state.recordingSequences.push(action.payload.sequence);
    }
  }) as CaseReducer<ShortcutsState, PayloadAction<{ sequence: string }>>,

  removeCapturedSequence: ((state, action) => {
    state.recordingSequences = state.recordingSequences.filter((s) => s !== action.payload.sequence);
  }) as CaseReducer<ShortcutsState, PayloadAction<{ sequence: string }>>,
};
