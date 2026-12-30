/** True when the focused control went away, which leaves focus on the page or on the dialog around it. */
export function focusIsLost(): boolean {
  const active = document.activeElement;
  return active === null || active === document.body || active.getAttribute('role') === 'dialog';
}
