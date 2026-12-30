import type { ReactNode } from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';

import { renderWithProviders } from '../../__test-utils__';

const hoisted = vi.hoisted(() => ({ getSetInventory: vi.fn(), saveSetPreferences: vi.fn() }));

vi.mock('@app/services', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/services')>()),
  cardDatabaseService: hoisted,
}));
vi.mock('@app/components', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/components')>()),
  VirtualRows: <T, >({ items, renderRow }: { items: T[]; renderRow: (item: T, i: number) => ReactNode }) => (
    <div role="rowgroup">{items.map((item, i) => <div key={i}>{renderRow(item, i)}</div>)}</div>
  ),
}));
vi.mock('./CardImportForm', () => ({ default: () => null }));
vi.mock('./CardDatabaseOverview', () => ({ default: () => null }));
vi.mock('./EditTokens', () => ({ default: () => null }));

import { askBeforeLeaving } from '../../services/leaveGuard';
import CardImportDialog from './CardImportDialog';

const handleClose = vi.fn();
const elsewhere = vi.fn();
const button = (name: string) => screen.getByRole('button', { name });
const prompt = () => screen.queryByRole('dialog', { name: 'ManageSets.unsaved.title' });
const keep = () => fireEvent.click(button('ManageSets.unsaved.keep'));
const discard = () => fireEvent.click(button('ManageSets.unsaved.discard'));
const tab = (name: string) => screen.getByRole('tab', { name: `CardImportDialog.tab.${name}` });
const set = (code: string) => screen.getByRole('checkbox', { name: code });
const toggle = (code: string) => {
  act(() => set(code).focus());
  fireEvent.click(set(code));
};
const save = () => fireEvent.click(button('ManageSets.button.save'));

async function openSets() {
  hoisted.getSetInventory.mockResolvedValue({
    sets: ['NEO', 'LEA'].map((code) => ({ name: { value: code }, longname: { value: code } })),
    preferences: ['NEO', 'LEA'].map((code, i) => ({ code, sortKey: i + 1, enabled: true, isKnown: true })),
  });
  hoisted.saveSetPreferences.mockResolvedValue(undefined);
  renderWithProviders(<CardImportDialog isOpen handleClose={handleClose} initialTab="sets" />);
  await screen.findByRole('checkbox', { name: 'NEO' });
}

/** Holds the next save until the returned function is called. */
function holdSave() {
  let finish = () => {};
  hoisted.saveSetPreferences.mockImplementationOnce(() => new Promise<void>((resolve) => {
    finish = resolve;
  }));
  return () => act(async () => finish());
}

const closed = () => expect(handleClose).toHaveBeenCalledTimes(1);
const exits: [string, () => void, () => void][] = [
  ['another tab', () => fireEvent.click(tab('database')), () => expect(tab('database')).toHaveAttribute('aria-selected', 'true')],
  ['the close button', () => fireEvent.click(button('Common.action.close')), closed],
  ['Escape', () => fireEvent.keyDown(set('LEA'), { key: 'Escape' }), closed],
  ['the backdrop', () => fireEvent.click(screen.getByRole('dialog', { name: 'CardImportDialog.title' }).previousElementSibling!), closed],
  ['a page opened from a notification', () => act(() => askBeforeLeaving(elsewhere)), () => expect(elsewhere).toHaveBeenCalledTimes(1)],
];

describe('unsaved set changes', () => {
  it.each(exits)('asks before %s discards them', async (_name, leave, left) => {
    await openSets();
    toggle('LEA');

    leave();
    expect(prompt()).toBeInTheDocument();
    expect(button('ManageSets.unsaved.keep')).toHaveFocus();
    keep();
    expect(prompt()).toBeNull();
    expect(set('LEA')).not.toBeChecked();
    expect(set('LEA')).toHaveFocus();
    expect(handleClose).not.toHaveBeenCalled();
    expect(elsewhere).not.toHaveBeenCalled();

    leave();
    discard();
    left();
    expect(prompt()).toBeNull();
    expect(hoisted.saveSetPreferences).not.toHaveBeenCalled();
  });

  it.each(exits)('goes straight to %s when a change was undone', async (_name, leave, left) => {
    await openSets();
    toggle('LEA');
    toggle('LEA');
    leave();
    left();
    expect(prompt()).toBeNull();
  });

  it('returns to the list when the control they last used cannot take focus', async () => {
    await openSets();
    fireEvent.click(screen.getByText('LEA', { selector: '.is-code' }));
    act(() => button('ManageSets.move.up').focus());
    fireEvent.click(button('ManageSets.move.up'));
    fireEvent.click(button('ManageSets.column.code')); // Moving is off while sorted.
    expect(button('ManageSets.move.up')).toBeDisabled();
    fireEvent.click(tab('database'));
    keep();
    expect(screen.getByRole('grid')).toHaveFocus();
  });

  it('does not ask when they cancel', async () => {
    await openSets();
    toggle('LEA');
    fireEvent.click(button('ManageSets.button.cancel'));
    closed();
    expect(prompt()).toBeNull();
  });

  it('closes after a save without asking', async () => {
    await openSets();
    toggle('LEA');
    const finish = holdSave();
    save();
    fireEvent.keyDown(set('LEA'), { key: 'Escape' });
    expect(prompt()).toBeNull();
    expect(handleClose).not.toHaveBeenCalled();
    await finish();
    await waitFor(closed);
    expect(prompt()).toBeNull();
  });

  it('asks before a finished save closes the window on a newer change', async () => {
    await openSets();
    toggle('LEA');
    const finish = holdSave();
    save();
    toggle('NEO');
    await finish();

    await waitFor(() => expect(prompt()).toBeInTheDocument());
    keep();
    expect(handleClose).not.toHaveBeenCalled();
    expect(set('NEO')).not.toBeChecked();
    expect(set('NEO')).toHaveFocus();
    save();
    await waitFor(closed);
    expect(hoisted.saveSetPreferences).toHaveBeenLastCalledWith([
      { code: 'NEO', sortKey: 1, enabled: false, isKnown: true },
      { code: 'LEA', sortKey: 2, enabled: false, isKnown: true },
    ]);
  });

  it('waits for the save before leaving when a change was undone meanwhile', async () => {
    await openSets();
    toggle('LEA');
    const finish = holdSave();
    save();
    toggle('LEA');
    fireEvent.click(tab('database'));
    expect(tab('sets')).toHaveAttribute('aria-selected', 'true');
    await finish();

    await waitFor(() => expect(prompt()).toBeInTheDocument());
    keep();
    expect(set('LEA')).toBeChecked();
    expect(button('ManageSets.button.save')).toBeEnabled();
  });

  it('goes where they asked during the save, instead of closing the window', async () => {
    await openSets();
    toggle('LEA');
    const finish = holdSave();
    save();
    fireEvent.click(tab('database'));
    await finish();
    await waitFor(() => expect(tab('database')).toHaveAttribute('aria-selected', 'true'));
    expect(prompt()).toBeNull();
    expect(handleClose).not.toHaveBeenCalled();
  });

  it('goes where they asked during the save after discarding a newer change', async () => {
    await openSets();
    toggle('LEA');
    const finish = holdSave();
    save();
    toggle('NEO');
    act(() => askBeforeLeaving(elsewhere));
    await finish();
    await waitFor(() => expect(prompt()).toBeInTheDocument());
    discard();
    expect(elsewhere).toHaveBeenCalledTimes(1);
    expect(handleClose).not.toHaveBeenCalled();
  });

  it('asks when the save they left behind fails', async () => {
    await openSets();
    toggle('LEA');
    hoisted.saveSetPreferences.mockRejectedValueOnce(new Error('quota'));
    save();
    fireEvent.click(tab('database'));
    await waitFor(() => expect(prompt()).toBeInTheDocument());
    keep();
    expect(set('LEA')).not.toBeChecked();
    expect(screen.getByText('ManageSets.error.save')).toBeInTheDocument();
  });
});
