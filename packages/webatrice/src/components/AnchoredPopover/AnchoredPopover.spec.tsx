import { useRef, useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { DialogShell } from '@app/dialogs';

import { AnchoredPopover } from './AnchoredPopover';

function Harness() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={trigger} type="button" onClick={() => setOpen(true)}>Open</button>
      <button type="button">Elsewhere</button>
      {open && (
        <AnchoredPopover anchor={trigger} label="Panel" onClose={() => setOpen(false)}>
          <input aria-label="Field" data-autofocus />
          <button type="button" onClick={() => setOpen(false)}>Done</button>
        </AnchoredPopover>
      )}
    </>
  );
}

describe('AnchoredPopover focus', () => {
  it('focuses a panel with nothing to operate, so Escape still closes it and Tab still leaves it', async () => {
    const user = userEvent.setup();
    function Info() {
      const [open, setOpen] = useState(false);
      const trigger = useRef<HTMLButtonElement>(null);
      return (
        <>
          <button ref={trigger} type="button" onClick={() => setOpen(true)}>Open</button>
          <button type="button">Elsewhere</button>
          {open && <AnchoredPopover anchor={trigger} label="Panel" onClose={() => setOpen(false)}>Details</AnchoredPopover>}
        </>
      );
    }
    render(<Info />);
    const open = screen.getByRole('button', { name: 'Open' });
    for (const [leave, next] of [['{Escape}', open], ['{Shift>}{Tab}{/Shift}', open],
      ['{Tab}', screen.getByRole('button', { name: 'Elsewhere' })]] as const) {
      await user.click(open);
      expect(screen.getByRole('dialog', { name: 'Panel' })).toHaveFocus();
      await user.keyboard(leave);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(next).toHaveFocus();
    }
  });

  it('focuses the panel field, and Escape closes it and returns focus to the trigger', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByLabelText('Field')).toHaveFocus();

    fireEvent.keyDown(screen.getByLabelText('Field'), { key: 'Escape' });

    expect(screen.queryByRole('dialog', { name: 'Panel' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
  });

  it('returns focus to the trigger when a button inside closes it', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    screen.getByRole('button', { name: 'Done' }).focus();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
  });

  it('closes when Tab leaves either end, carrying on from the trigger', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const open = screen.getByRole('button', { name: 'Open' });
    await user.click(open);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Done' })).toHaveFocus();
    await user.tab();
    expect(screen.queryByRole('dialog', { name: 'Panel' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus();

    await user.click(open);
    await user.tab({ shift: true });
    expect(screen.queryByRole('dialog', { name: 'Panel' })).not.toBeInTheDocument();
    expect(open).toHaveFocus();
  });

  it('closes when focus leaves it, without pulling focus back', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });

    fireEvent.focusOut(screen.getByLabelText('Field'), { relatedTarget: elsewhere });

    expect(screen.queryByRole('dialog', { name: 'Panel' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open' })).not.toHaveFocus();
  });
});

describe('AnchoredPopover inside a dialog', () => {
  it('stays usable while the dialog is modal, and an outside press closes only the popover', async () => {
    const user = userEvent.setup();
    const closeDialog = vi.fn();
    render(<DialogShell isOpen title="Form" handleClose={closeDialog}><Harness /></DialogShell>);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const panel = screen.getByRole('dialog', { name: 'Panel' });
    expect(panel.closest('[inert]')).toBeNull();

    await user.click(panel.previousElementSibling!);

    expect(panel).not.toBeInTheDocument();
    expect(closeDialog).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
  });
});
