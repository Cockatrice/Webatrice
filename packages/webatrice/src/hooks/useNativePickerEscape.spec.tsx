import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { DialogShell } from '@app/dialogs';

import { useNativePickerEscape } from './useNativePickerEscape';

function Page() {
  useNativePickerEscape();
  const [open, setOpen] = useState(true);
  return (
    <DialogShell isOpen={open} handleClose={() => setOpen(false)} title="Create token">
      <input aria-label="Name" defaultValue="Goblin" />
      <select aria-label="Color"><option>red</option></select>
    </DialogShell>
  );
}

// jsdom has no lists to open, so the test plays the browser.
function browser({ knowsOpen, listOpen }: { knowsOpen: boolean; listOpen: boolean }) {
  const { matches } = HTMLSelectElement.prototype;
  vi.stubGlobal('CSS', { supports: () => knowsOpen });
  vi.spyOn(HTMLSelectElement.prototype, 'matches').mockImplementation(function mocked(this: HTMLSelectElement, selector) {
    if (!selector.includes(':open')) {
      return matches.call(this, selector);
    }
    if (!knowsOpen) {
      throw new SyntaxError(selector);
    }
    return listOpen;
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('leaves Escape to an open native list, and closes the dialog once the list is closed', async () => {
  const user = userEvent.setup();
  browser({ knowsOpen: true, listOpen: true });
  render(<Page />);
  screen.getByRole('combobox', { name: 'Color' }).focus();

  await user.keyboard('{Escape}');
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Goblin');

  vi.restoreAllMocks();
  browser({ knowsOpen: true, listOpen: false });
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('still closes the dialog in a browser that does not know :open', async () => {
  const user = userEvent.setup();
  const errors = vi.fn((event: ErrorEvent) => event.preventDefault());
  window.addEventListener('error', errors);
  browser({ knowsOpen: false, listOpen: true });
  render(<Page />);
  screen.getByRole('combobox', { name: 'Color' }).focus();

  await user.keyboard('{Escape}');
  window.removeEventListener('error', errors);
  expect(errors).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
