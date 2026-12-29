import { useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { DialogShell } from '@app/dialogs';

import { FlagPicker } from './FlagPicker';

const options = ['None', 'Cambodia', 'Cameroon', 'Canada', 'United Kingdom', 'United States']
  .map((label) => ({ value: label === 'None' ? '' : label, label }));

function setup() {
  const user = userEvent.setup();
  const onBlur = vi.fn();
  const closeDialog = vi.fn();
  function Form() {
    const [value, setValue] = useState('');
    return (
      <DialogShell isOpen title="Form" handleClose={closeDialog}>
        <FlagPicker label="Country" value={value} options={options} onChange={setValue} onBlur={onBlur} />
        <button type="button">After</button>
      </DialogShell>
    );
  }
  render(<Form />);
  const field = screen.getByRole('combobox', { name: 'Country' });
  act(() => field.focus());
  const active = () => document.getElementById(field.getAttribute('aria-activedescendant') ?? '')?.textContent;
  return { user, field, active, onBlur, closeDialog };
}

const list = () => screen.queryByRole('listbox', { name: 'Country' });

describe('FlagPicker', () => {
  it.each(['{Enter}', ' ', '{ArrowDown}', '{ArrowUp}'])('opens on the current choice with "%s"', async (key) => {
    const { user, active } = setup();
    await user.keyboard(key);
    expect(list()).toBeInTheDocument();
    expect(active()).toBe('None');
  });

  it('moves with arrows, Home and End, and waits for Enter to choose', async () => {
    const { user, field, active } = setup();
    await user.keyboard('{Enter}{End}');
    expect(active()).toBe('United States');
    await user.keyboard('{Home}{ArrowDown}');
    expect(active()).toBe('Cambodia');
    expect(field).toHaveTextContent('None');
    await user.keyboard('{Enter}');
    expect(field).toHaveTextContent('Cambodia');
    expect(list()).not.toBeInTheDocument();
    expect(field).toHaveFocus();
  });

  it('jumps to a typed name in the open list, spaces included', async () => {
    const { user, field, active } = setup();
    await user.keyboard('{Enter}united s');
    expect(active()).toBe('United States');
    expect(field).toHaveTextContent('None');
  });

  it('chooses with Space straight after a typed name', async () => {
    const { user, field } = setup();
    await user.keyboard('{Enter}can ');
    expect(field).toHaveTextContent('Canada');
    expect(list()).not.toBeInTheDocument();
  });

  it('chooses while closed as a name is typed, recovers from a wrong key, and keeps it on Tab', async () => {
    const { user, field, onBlur } = setup();
    await user.keyboard('?can');
    expect(field).toHaveTextContent('Canada');
    expect(list()).not.toBeInTheDocument();
    expect(onBlur).not.toHaveBeenCalled();
    await user.tab();
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();
    expect(field).toHaveTextContent('Canada');
    expect(onBlur).toHaveBeenCalledOnce();
  });

  it('closes on Tab without choosing or leaving the field', async () => {
    const { user, field } = setup();
    await user.keyboard('{Enter}{End}');
    await user.tab();
    expect(list()).not.toBeInTheDocument();
    expect(field).toHaveTextContent('None');
    expect(field).toHaveFocus();
  });

  it('closes only the list on Escape, then lets the dialog have the next one', async () => {
    const { user, field, closeDialog } = setup();
    await user.keyboard('{Enter}{Escape}');
    expect(list()).not.toBeInTheDocument();
    expect(field).toHaveFocus();
    expect(closeDialog).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(closeDialog).toHaveBeenCalledOnce();
  });

  it('picks with the mouse and keeps focus on the field', async () => {
    const { user, field } = setup();
    await user.click(field);
    await user.click(screen.getByRole('option', { name: 'Canada' }));
    expect(field).toHaveTextContent('Canada');
    expect(field).toHaveFocus();
    await user.click(field);
    expect(screen.getByRole('option', { name: 'Canada' })).toHaveAttribute('aria-selected', 'true');
  });
});
