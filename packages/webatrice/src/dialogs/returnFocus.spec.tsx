import { useState } from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { renderWithProviders } from '../__test-utils__';
import { DialogReturnFocusContext } from '../hooks/useDialogFocus';
import ConfirmDialog from './ConfirmDialog/ConfirmDialog';
import PromptDialog from './PromptDialog/PromptDialog';
import DialogShell from './DialogShell/DialogShell';

it.each(['confirm', 'prompt'])('returns the %s dialog to the loading dialog opener', async (kind) => {
  function Flow() {
    const [stage, setStage] = useState('idle');
    const close = () => setStage('idle');
    return <>
      <button onClick={() => setStage('loading')}>Open</button>
      {stage === 'loading' && <DialogShell isOpen title="Loading">
        <button onClick={() => setStage('ready')}>Complete</button>
      </DialogShell>}
      {kind === 'confirm'
        ? <ConfirmDialog isOpen={stage === 'ready'} title="Confirm" message="Ready"
          confirmLabel="Confirm" onConfirm={close} onCancel={close} />
        : <PromptDialog isOpen={stage === 'ready'} title="Prompt" label="Value" onSubmit={close} onCancel={close} />}
    </>;
  }
  const user = userEvent.setup();
  renderWithProviders(<Flow />);
  const opener = screen.getByRole('button', { name: 'Open' });
  await user.click(opener);
  await user.click(screen.getByRole('button', { name: 'Complete' }));
  await user.keyboard('{Escape}');
  await waitFor(() => expect(opener).toHaveFocus());
});

it.each(['confirm', 'prompt'])('uses the shared return-focus fallback when the %s opener disappears', async (kind) => {
  function Flow({ showOpener = true }: { showOpener?: boolean }) {
    const [open, setOpen] = useState(false);
    const close = () => setOpen(false);
    return <DialogReturnFocusContext.Provider value={opener => opener.closest('section')}>
      <section aria-label="Origin">
        {showOpener && <button onClick={() => setOpen(true)}>Open</button>}
      </section>
      {kind === 'confirm'
        ? <ConfirmDialog isOpen={open} title="Confirm" message="Ready" confirmLabel="Confirm" onConfirm={close} onCancel={close} />
        : <PromptDialog isOpen={open} title="Prompt" label="Value" onSubmit={close} onCancel={close} />}
    </DialogReturnFocusContext.Provider>;
  }
  const user = userEvent.setup();
  const { rerender } = renderWithProviders(<Flow />);
  await user.click(screen.getByRole('button', { name: 'Open' }));
  rerender(<Flow showOpener={false} />);
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.getByRole('region', { name: 'Origin' })).toHaveFocus());
});

it('keeps focus in the dialog underneath when the button that opened a prompt is disabled by its answer', async () => {
  function Flow() {
    const [stage, setStage] = useState('list');
    return <>
      <DialogShell isOpen title="Games" handleClose={() => {}}>
        <button disabled={stage === 'joining'} onClick={() => setStage('password')}>Join</button>
      </DialogShell>
      <PromptDialog
        isOpen={stage === 'password'}
        title="Password"
        label="Value"
        onSubmit={() => setStage('joining')}
        onCancel={() => setStage('list')}
      />
    </>;
  }
  const user = userEvent.setup();
  renderWithProviders(<Flow />);
  await user.click(screen.getByRole('button', { name: 'Join' }));
  await user.keyboard('{Enter}');
  await waitFor(() => expect(screen.getByRole('dialog', { name: 'Games' })).toHaveFocus());
});

it('goes to the nearest landmark when the answer disables the button that opened the last dialog', async () => {
  function Flow() {
    const [stage, setStage] = useState('idle');
    return <section aria-label="Storage">
      <button disabled={stage === 'clearing'} onClick={() => setStage('confirming')}>Clear</button>
      <ConfirmDialog
        isOpen={stage === 'confirming'}
        title="Clear"
        message="Sure?"
        confirmLabel="Confirm"
        onConfirm={() => setStage('clearing')}
        onCancel={() => setStage('idle')}
      />
    </section>;
  }
  const user = userEvent.setup();
  renderWithProviders(<Flow />);
  await user.click(screen.getByRole('button', { name: 'Clear' }));
  await user.keyboard('{Enter}');
  expect(screen.getByRole('region', { name: 'Storage' })).toHaveFocus();
});

// Presses Enter on whatever has focus, as the browser does: a prevented keydown activates nothing.
function pressEnter(repeat: boolean) {
  const target = document.activeElement!;
  if (fireEvent.keyDown(target, { key: 'Enter', repeat })) {
    if (target instanceof HTMLInputElement) {
      fireEvent.submit(target.form!);
    } else {
      fireEvent.click(target);
    }
  }
}

it.each(['confirm', 'prompt'])('answers a %s only once however long Enter is held', (kind) => {
  const answer = vi.fn();
  function Flow() {
    const [open, setOpen] = useState(false);
    const yes = () => {
      answer();
      setOpen(false);
    };
    return <>
      <button onClick={() => setOpen(true)}>Open</button>
      {kind === 'confirm'
        ? <ConfirmDialog isOpen={open} title="Delete" message="Sure?"
          confirmLabel="Confirm" onConfirm={yes} onCancel={() => setOpen(false)} />
        : <PromptDialog isOpen={open} title="Name" label="Value" onSubmit={yes} onCancel={() => setOpen(false)} />}
    </>;
  }
  renderWithProviders(<Flow />);
  screen.getByRole('button', { name: 'Open' }).focus();

  pressEnter(false);
  for (let i = 0; i < 5; i++) {
    pressEnter(true);
  }
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(answer).not.toHaveBeenCalled();
  fireEvent.keyUp(document.activeElement!, { key: 'Enter' });

  pressEnter(false);
  for (let i = 0; i < 5; i++) {
    pressEnter(true);
  }
  expect(answer).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.keyUp(document.activeElement!, { key: 'Enter' });

  pressEnter(true);
  expect(screen.getByRole('dialog')).toBeInTheDocument();
});

it('leaves a new held Enter alone when the release of the last one was missed', async () => {
  function Flow() {
    const [open, setOpen] = useState(true);
    return <ConfirmDialog isOpen={open} title="Notice" message="Read"
      confirmLabel="Confirm" onConfirm={() => setOpen(false)} onCancel={() => {}} />;
  }
  const shortcut = vi.fn();
  window.addEventListener('keydown', shortcut);
  renderWithProviders(<Flow />);
  pressEnter(false);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  shortcut.mockClear();

  fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true });
  for (let i = 0; i < 3; i++) {
    fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true, repeat: true });
  }
  window.removeEventListener('keydown', shortcut);
  expect(shortcut).toHaveBeenCalledTimes(4);
});

it('still lets a held Enter add lines to a text area', () => {
  renderWithProviders(<DialogShell isOpen title="Notes"><textarea aria-label="Notes" /></DialogShell>);
  expect(fireEvent.keyDown(screen.getByRole('textbox', { name: 'Notes' }), { key: 'Enter', repeat: true })).toBe(true);
});
