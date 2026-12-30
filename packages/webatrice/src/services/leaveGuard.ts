export type LeaveGuard = (go: () => void, stay?: () => void) => void;

let guard: LeaveGuard | null = null;

/** Puts `next` in charge of anything that would lose unsaved edits, until the returned function is called. */
export function setLeaveGuard(next: LeaveGuard): () => void {
  guard = next;
  return () => {
    if (guard === next) {
      guard = null;
    }
  };
}

/** Runs `go` now, or once the player agrees to lose their unsaved edits. Runs `stay` if they keep them. */
export function askBeforeLeaving(go: () => void, stay?: () => void): void {
  if (guard) {
    guard(go, stay);
  } else {
    go();
  }
}
