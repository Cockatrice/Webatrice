export interface ShortcutsState {
  overrides: Record<string, string[]>;
  hydrated: boolean;
  recordingActionId: string | null;
  recordingSequences: string[];
  /** The next key combination pressed is recorded. */
  capturing: boolean;
}
