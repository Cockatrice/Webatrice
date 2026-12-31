import { act, fireEvent, screen, waitFor } from '@testing-library/react';

import { TokenNameConflictError, type Token } from '@app/services';
import { renderWithProviders } from '../../__test-utils__';

const hoisted = vi.hoisted(() => ({ getCustomTokens: vi.fn(), saveCustomTokens: vi.fn(), isNameTaken: vi.fn() }));

vi.mock('@app/services', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/services')>()),
  cardDatabaseService: hoisted,
}));
vi.mock('./CardImportForm', () => ({ default: () => null }));
vi.mock('./CardDatabaseOverview', () => ({ default: () => null }));
vi.mock('./ManageSets', () => ({ default: () => null }));

import { askBeforeLeaving } from '../../services/leaveGuard';
import CardImportDialog from './CardImportDialog';
import { createCustomToken } from './customTokens';

const handleClose = vi.fn();
const prompt = () => screen.queryByRole('dialog', { name: 'EditTokens.unsaved.title' });
const keepButton = () => screen.getByRole('button', { name: 'EditTokens.unsaved.keep' });
const keep = () => fireEvent.click(keepButton());
const discard = () => fireEvent.click(screen.getByRole('button', { name: 'EditTokens.unsaved.discard' }));
const annotation = () => screen.getByLabelText('Annotation');
const token = (name: string) => screen.getByRole('option', { name });
const tab = (name: string) => screen.getByRole('tab', { name: `CardImportDialog.tab.${name}` });
const edit = (value: string) => {
  annotation().focus();
  fireEvent.change(annotation(), { target: { value } });
};
const add = (name: string) => {
  fireEvent.change(screen.getByLabelText('EditTokens.label.newName'), { target: { value: name } });
  fireEvent.click(screen.getByRole('button', { name: 'EditTokens.button.add' }));
};
const cardDatabase = () => screen.getByRole('dialog', { name: 'CardImportDialog.title' });

async function openSpirit() {
  let stored: Token[] = [createCustomToken('Spirit'), createCustomToken('Zombie')];
  hoisted.getCustomTokens.mockResolvedValue(stored);
  hoisted.isNameTaken.mockResolvedValue(false);
  hoisted.saveCustomTokens.mockImplementation(async (changed: Token[], removed: string[]) => {
    const names = [...removed, ...changed.map((item) => item.name.value)];
    stored = [...stored.filter((item) => !names.includes(item.name.value)), ...changed];
    return stored;
  });
  renderWithProviders(<CardImportDialog isOpen handleClose={handleClose} initialTab="tokens" />);
  fireEvent.click(await screen.findByRole('option', { name: 'Spirit' }));
}

/** Holds the next save until the returned function is called. */
function holdSave() {
  let finish = () => {};
  const save = hoisted.saveCustomTokens.getMockImplementation()!;
  hoisted.saveCustomTokens.mockImplementationOnce(async (changed: Token[], removed: string[]) => {
    await new Promise<void>((resolve) => {
      finish = resolve;
    });
    return save(changed, removed);
  });
  return () => finish();
}

async function startAddingAngel() {
  const nameCheck = Promise.withResolvers<boolean>();
  hoisted.isNameTaken.mockReturnValueOnce(nameCheck.promise);
  add('Angel');
  await waitFor(() => expect(hoisted.isNameTaken).toHaveBeenCalledWith('Angel'));
  return () => nameCheck.resolve(false);
}

const elsewhere = vi.fn();
const exits: [string, () => void, () => void | Promise<unknown>][] = [
  ['another tab', () => fireEvent.click(tab('database')), () => expect(tab('database')).toHaveAttribute('aria-selected', 'true')],
  ['the close button', () => fireEvent.click(screen.getByRole('button', { name: 'Common.action.close' })),
    () => expect(handleClose).toHaveBeenCalledTimes(1)],
  ['Escape', () => fireEvent.keyDown(annotation(), { key: 'Escape' }), () => expect(handleClose).toHaveBeenCalledTimes(1)],
  ['the backdrop', () => fireEvent.click(cardDatabase().previousElementSibling!), () => expect(handleClose).toHaveBeenCalledTimes(1)],
  ['another token', () => fireEvent.click(token('Zombie')), () => {
    expect(token('Zombie')).toHaveAttribute('aria-selected', 'true');
    expect(token('Zombie')).toHaveFocus();
    expect(annotation()).toHaveValue('');
  }],
  ['an arrow key in the token list', () => fireEvent.keyDown(token('Spirit'), { key: 'ArrowDown' }), () => {
    expect(token('Zombie')).toHaveAttribute('aria-selected', 'true');
    expect(token('Zombie')).toHaveFocus();
  }],
  ['a new token', () => add('Angel'), () => waitFor(() => expect(token('Angel')).toHaveAttribute('aria-selected', 'true'))],
  ['a page opened from a notification', () => act(() => askBeforeLeaving(elsewhere)), () => expect(elsewhere).toHaveBeenCalledTimes(1)],
];

describe('unsaved token edits', () => {
  it.each(exits)('asks before %s discards them', async (_name, leave, left) => {
    await openSpirit();
    edit('Flying');

    leave();
    await waitFor(() => expect(prompt()).toBeInTheDocument());
    keep();
    expect(prompt()).toBeNull();
    expect(token('Spirit')).toHaveAttribute('aria-selected', 'true');
    expect(annotation()).toHaveValue('Flying');
    expect(annotation()).toHaveFocus();
    expect(handleClose).not.toHaveBeenCalled();
    expect(elsewhere).not.toHaveBeenCalled();
    expect(hoisted.saveCustomTokens).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('button', { name: 'EditTokens.button.add' })).toBeEnabled());

    leave();
    await waitFor(() => expect(prompt()).toBeInTheDocument());
    discard();
    await left();
    expect(prompt()).toBeNull();
  });

  it.each(exits)('goes straight to %s when an edit was undone', async (_name, leave, left) => {
    await openSpirit();
    edit('Flying');
    edit('');
    leave();
    await left();
    expect(prompt()).toBeNull();
  });

  it('starts on Keep editing, and Escape closes only the prompt', async () => {
    await openSpirit();
    edit('Flying');
    fireEvent.click(tab('database'));
    expect(keepButton()).toHaveFocus();
    fireEvent.keyDown(keepButton(), { key: 'Escape' });
    expect(prompt()).toBeNull();
    expect(cardDatabase()).toBeInTheDocument();
    expect(annotation()).toHaveValue('Flying');
  });

  it('does not ask after a save, even when leaving while it runs', async () => {
    await openSpirit();
    edit('Flying');
    const finish = holdSave();
    fireEvent.click(screen.getByRole('button', { name: 'EditTokens.button.apply' }));
    await waitFor(() => expect(hoisted.saveCustomTokens).toHaveBeenCalled());

    fireEvent.click(tab('database'));
    expect(prompt()).toBeNull();
    expect(tab('tokens')).toHaveAttribute('aria-selected', 'true');
    await act(async () => finish());
    await waitFor(() => expect(tab('database')).toHaveAttribute('aria-selected', 'true'));
    expect(prompt()).toBeNull();
  });

  it.each([true, false])('releases Add when removal takes away the token (prompt visible: %s)', async (visible) => {
    await openSpirit();
    const finish = holdSave();
    fireEvent.click(screen.getByRole('button', { name: 'EditTokens.button.remove' }));
    edit('Flying');
    const finishCheck = await startAddingAngel();
    if (visible) {
      await act(async () => finishCheck());
      expect(prompt()).toBeInTheDocument();
      await act(async () => finish());
    } else {
      await act(async () => {
        finishCheck();
        finish();
      });
    }

    expect(screen.queryByRole('option', { name: 'Spirit' })).toBeNull();
    expect(prompt()).toBeNull();
    expect(screen.getByRole('button', { name: 'EditTokens.button.add' })).toBeEnabled();
    expect(screen.getByLabelText('EditTokens.label.newName')).toHaveValue('Angel');
    expect(hoisted.saveCustomTokens).toHaveBeenCalledTimes(1);
    add('Angel');
    await waitFor(() => expect(token('Angel')).toHaveAttribute('aria-selected', 'true'));
  });

  it('continues adding when removal finishes without a question to cancel', async () => {
    await openSpirit();
    const finish = holdSave();
    fireEvent.click(screen.getByRole('button', { name: 'EditTokens.button.remove' }));
    const finishCheck = await startAddingAngel();
    await act(async () => finish());
    await act(async () => finishCheck());

    expect(token('Angel')).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('option', { name: 'Spirit' })).toBeNull();
  });

  it('keeps the question and edits if removal fails', async () => {
    await openSpirit();
    const removal = Promise.withResolvers<Token[]>();
    hoisted.saveCustomTokens.mockReturnValueOnce(removal.promise);
    fireEvent.click(screen.getByRole('button', { name: 'EditTokens.button.remove' }));
    edit('Flying');
    add('Angel');
    await waitFor(() => expect(prompt()).toBeInTheDocument());
    await act(async () => removal.reject(new Error('quota')));

    keep();
    await waitFor(() => expect(screen.getByRole('button', { name: 'EditTokens.button.add' })).toBeEnabled());
    expect(annotation()).toHaveValue('Flying');
    expect(hoisted.saveCustomTokens).toHaveBeenCalledTimes(1);
  });

  it('honours a tab chosen while Add checks the name and the current token is saving', async () => {
    await openSpirit();
    edit('Flying');
    const finish = holdSave();
    fireEvent.click(screen.getByRole('button', { name: 'EditTokens.button.apply' }));
    await waitFor(() => expect(hoisted.saveCustomTokens).toHaveBeenCalled());
    const finishCheck = await startAddingAngel();
    fireEvent.click(tab('database'));
    await act(async () => finishCheck());
    expect(tab('tokens')).toHaveAttribute('aria-selected', 'true');
    await act(async () => finish());

    expect(tab('database')).toHaveAttribute('aria-selected', 'true');
    expect(hoisted.saveCustomTokens).toHaveBeenCalledTimes(1);
    expect(prompt()).toBeNull();
  });

  it('keeps the later choice and newer edits when the new token finishes saving', async () => {
    await openSpirit();
    const finish = holdSave();
    add('Angel');
    await waitFor(() => expect(hoisted.saveCustomTokens).toHaveBeenCalled());
    fireEvent.click(token('Zombie'));
    edit('Decayed');
    await act(async () => finish());

    expect(token('Angel')).toHaveAttribute('aria-selected', 'false');
    expect(token('Zombie')).toHaveAttribute('aria-selected', 'true');
    expect(annotation()).toHaveValue('Decayed');
    expect(prompt()).toBeNull();
    fireEvent.click(tab('database'));
    keep();
    expect(annotation()).toHaveValue('Decayed');
  });

  it('does not reopen the question after keeping edits while the name check runs', async () => {
    await openSpirit();
    edit('Flying');
    const finishCheck = await startAddingAngel();
    fireEvent.click(tab('database'));
    keep();
    await act(async () => finishCheck());

    expect(prompt()).toBeNull();
    expect(annotation()).toHaveValue('Flying');
    expect(screen.getByRole('button', { name: 'EditTokens.button.add' })).toBeEnabled();
    expect(hoisted.saveCustomTokens).not.toHaveBeenCalled();
  });

  it.each([true, false])('keeps what is typed while a save runs (leaving meanwhile: %s)', async (leaves) => {
    await openSpirit();
    edit('A');
    const finish = holdSave();
    fireEvent.click(screen.getByRole('button', { name: 'EditTokens.button.apply' }));
    await waitFor(() => expect(hoisted.saveCustomTokens).toHaveBeenCalled());
    if (leaves) {
      fireEvent.click(tab('database'));
    }
    edit('B');
    await act(async () => finish());

    const save = screen.getByRole('button', { name: 'EditTokens.button.apply' });
    await waitFor(() => expect(save).toBeEnabled());
    expect(annotation()).toHaveValue('B');
    if (!leaves) {
      fireEvent.click(tab('database'));
    }
    expect(prompt()).toBeInTheDocument();
    keep();
    expect(annotation()).toHaveValue('B');

    fireEvent.click(save);
    await waitFor(() => expect(hoisted.saveCustomTokens).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(save).toBeDisabled());
    fireEvent.click(tab('database'));
    expect(prompt()).toBeNull();
    expect(tab('database')).toHaveAttribute('aria-selected', 'true');
  });

  it('waits for the save before leaving when the edit was undone meanwhile', async () => {
    await openSpirit();
    edit('Flying');
    const finish = holdSave();
    fireEvent.click(screen.getByRole('button', { name: 'EditTokens.button.apply' }));
    await waitFor(() => expect(hoisted.saveCustomTokens).toHaveBeenCalled());
    edit('');
    fireEvent.click(tab('database'));
    expect(tab('tokens')).toHaveAttribute('aria-selected', 'true');
    await act(async () => finish());

    await waitFor(() => expect(prompt()).toBeInTheDocument());
    keep();
    expect(annotation()).toHaveValue('');
    expect(screen.getByRole('button', { name: 'EditTokens.button.apply' })).toBeEnabled();
  });

  it('asks before a new token takes the place of what was typed while it was being added', async () => {
    await openSpirit();
    const finish = holdSave();
    add('Angel');
    await waitFor(() => expect(hoisted.saveCustomTokens).toHaveBeenCalled());
    edit('Flying');
    await act(async () => finish());

    await waitFor(() => expect(prompt()).toBeInTheDocument());
    keep();
    await waitFor(() => expect(screen.getByRole('button', { name: 'EditTokens.button.add' })).toBeEnabled());
    expect(screen.getByLabelText('EditTokens.label.newName')).toHaveValue('');
    expect(token('Angel')).toHaveAttribute('aria-selected', 'false');
    expect(token('Spirit')).toHaveAttribute('aria-selected', 'true');
    expect(annotation()).toHaveValue('Flying');
  });

  it('asks when the save they left behind fails', async () => {
    await openSpirit();
    edit('Flying');
    hoisted.saveCustomTokens.mockRejectedValueOnce(new Error('quota'));
    fireEvent.click(screen.getByRole('button', { name: 'EditTokens.button.apply' }));
    fireEvent.click(tab('database'));
    await waitFor(() => expect(prompt()).toBeInTheDocument());
    keep();
    expect(annotation()).toHaveValue('Flying');
  });

  it('keeps the edits without asking when the new name is taken', async () => {
    await openSpirit();
    edit('Flying');
    add('Zombie');
    expect(await screen.findByText('EditTokens.validation.conflict')).toBeInTheDocument();
    expect(prompt()).toBeNull();
    expect(annotation()).toHaveValue('Flying');
  });

  it('can retry a failed name check without losing the name or the current edit', async () => {
    await openSpirit();
    edit('Flying');
    hoisted.isNameTaken.mockRejectedValueOnce(new Error('database unavailable'));
    add('Angel');

    expect(await screen.findByRole('alert')).toHaveTextContent('EditTokens.error.nameCheck');
    expect(hoisted.saveCustomTokens).not.toHaveBeenCalled();
    expect(prompt()).toBeNull();
    expect(annotation()).toHaveValue('Flying');
    expect(screen.getByLabelText('EditTokens.label.newName')).toHaveValue('Angel');
    const retry = screen.getByRole('button', { name: 'EditTokens.button.add' });
    await waitFor(() => expect(retry).toBeEnabled());
    fireEvent.click(retry);
    await waitFor(() => expect(prompt()).toBeInTheDocument());
    discard();
    await waitFor(() => expect(token('Angel')).toHaveAttribute('aria-selected', 'true'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('can retry a failed add write without overriding a later selection or its edits', async () => {
    await openSpirit();
    const write = Promise.withResolvers<Token[]>();
    hoisted.saveCustomTokens.mockReturnValueOnce(write.promise);
    add('Angel');
    await waitFor(() => expect(hoisted.saveCustomTokens).toHaveBeenCalled());
    fireEvent.click(token('Zombie'));
    edit('Decayed');
    await act(async () => write.reject(new Error('quota')));

    expect(screen.getByRole('alert')).toHaveTextContent('EditTokens.error.save');
    expect(token('Zombie')).toHaveAttribute('aria-selected', 'true');
    expect(annotation()).toHaveValue('Decayed');
    expect(prompt()).toBeNull();
    expect(screen.getByLabelText('EditTokens.label.newName')).toHaveValue('Angel');
    const retry = screen.getByRole('button', { name: 'EditTokens.button.add' });
    expect(retry).toBeEnabled();
    fireEvent.click(retry);
    await waitFor(() => expect(prompt()).toBeInTheDocument());
    discard();
    await waitFor(() => expect(token('Angel')).toHaveAttribute('aria-selected', 'true'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a name conflict if the name was taken between checking and writing', async () => {
    await openSpirit();
    hoisted.saveCustomTokens.mockRejectedValueOnce(new TokenNameConflictError('Angel'));
    add('Angel');
    expect(await screen.findByText('EditTokens.validation.conflict')).toBeInTheDocument();
    expect(screen.queryByText('EditTokens.error.save')).toBeNull();
    expect(screen.getByLabelText('EditTokens.label.newName')).toHaveValue('Angel');
    expect(token('Spirit')).toHaveAttribute('aria-selected', 'true');
  });

  it('ignores the second half of the double-click that opened the prompt', async () => {
    await openSpirit();
    edit('Flying');
    fireEvent.click(token('Zombie'), { detail: 1 });
    const answer = screen.getByRole('button', { name: 'EditTokens.unsaved.discard' });
    expect(fireEvent.mouseDown(answer, { detail: 2 })).toBe(false); // Focus stays on Keep editing.
    fireEvent.click(answer, { detail: 2 });
    fireEvent.click(prompt()!.previousElementSibling!, { detail: 2 });
    expect(keepButton()).toHaveFocus();
    expect(annotation()).toHaveValue('Flying');

    fireEvent.mouseDown(answer, { detail: 1 });
    fireEvent.click(answer, { detail: 1 });
    expect(token('Zombie')).toHaveAttribute('aria-selected', 'true');
  });
});
