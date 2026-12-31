import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { renderWithProviders } from '../../../__test-utils__';
import { ShortcutProvider } from '../ShortcutProvider';
import type { ActionId } from '../types';
import SequenceEdit from './SequenceEdit';

vi.mock('../../../hooks/useSettings');

const UNBOUND: ActionId = 'game.prevPhase';
const NEXT_PHASE: ActionId = 'game.nextPhase';

function setup(actionId: ActionId) {
  const onClose = vi.fn();
  const { store } = renderWithProviders(
    <ShortcutProvider>
      <SequenceEdit actionId={actionId} onClose={onClose} />
    </ShortcutProvider>,
  );
  return {
    onClose,
    user: userEvent.setup(),
    recorded: () => store.getState().shortcuts.recordingSequences,
    overrides: () => store.getState().shortcuts.overrides,
  };
}

const button = (key: string) => screen.getByRole('button', { name: `ShortcutsTab.${key}` });
const hint = () => within(screen.getByRole('dialog')).getByRole('status').textContent;

describe('SequenceEdit', () => {
  it('records one combination, then lets the keyboard reach Save', async () => {
    const { user, onClose, overrides } = setup(UNBOUND);
    expect(button('recording')).toHaveFocus();
    expect(hint()).toBe('ShortcutsTab.recordingHint');

    await user.keyboard('{Control>}k{/Control}');
    expect(button('addAnotherBinding')).toHaveFocus();
    expect(hint()).toBe('ShortcutsTab.editingHint');

    await user.tab();
    expect(button('cancel')).toHaveFocus();
    await user.tab();
    expect(button('save')).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(overrides()).toEqual({ [UNBOUND]: ['Ctrl+KeyK'] });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['{Tab}', 'Tab'],
    ['{Shift>}{Tab}{/Shift}', 'Shift+Tab'],
    ['{Enter}', 'Enter'],
    ['[Space]', 'Space'],
  ])('records %s without moving focus or pressing a button', async (keys, sequence) => {
    const { user, onClose, recorded } = setup(UNBOUND);

    await user.keyboard(keys);

    expect(recorded()).toEqual([sequence]);
    expect(button('addAnotherBinding')).toHaveFocus();
    expect(hint()).toBe('ShortcutsTab.editingHint');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('starts from the default bindings and adds another to them', async () => {
    const { user, recorded, overrides } = setup(NEXT_PHASE);
    expect(recorded()).toEqual(['Tab', 'Ctrl+Space']);
    expect(button('addAnotherBinding')).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(button('recording')).toHaveFocus();
    await user.keyboard('{Control>}j{/Control}');
    await user.click(button('save'));

    expect(overrides()).toEqual({ [NEXT_PHASE]: ['Tab', 'Ctrl+Space', 'Ctrl+KeyJ'] });
  });

  it('removes a binding from the keyboard and keeps focus in the dialog', async () => {
    const { user, overrides } = setup(NEXT_PHASE);

    await user.tab({ shift: true });
    expect(screen.getAllByRole('button', { name: 'ShortcutsTab.removeBinding' })[1]).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(button('addAnotherBinding')).toHaveFocus();
    await user.click(button('save'));

    expect(overrides()).toEqual({ [NEXT_PHASE]: ['Tab'] });
  });

  it('can leave an action without a binding', async () => {
    const { user, overrides } = setup(NEXT_PHASE);

    await user.click(screen.getAllByRole('button', { name: 'ShortcutsTab.removeBinding' })[0]);
    await user.click(screen.getByRole('button', { name: 'ShortcutsTab.removeBinding' }));
    expect(button('addBinding')).toHaveFocus();
    await user.click(button('save'));

    expect(overrides()).toEqual({ [NEXT_PHASE]: [] });
  });

  it('leaves the default in place when nothing changed', async () => {
    const { user, onClose, overrides } = setup(NEXT_PHASE);

    await user.click(button('save'));

    expect(overrides()).toEqual({});
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['while recording', '{Escape}'],
    ['after recording', '{Tab}{Escape}'],
  ])('cancels on Escape %s', async (_when, keys) => {
    const { user, onClose, overrides } = setup(UNBOUND);

    await user.keyboard(keys);

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(overrides()).toEqual({});
  });

  it.each(['Tab', 'Enter', 'Space'])('ignores a recorded %s until it is released', (code) => {
    const { recorded } = setup(UNBOUND);
    const key = { code, key: code === 'Space' ? ' ' : code };
    const target = button('recording');

    fireEvent.keyDown(target, key);
    expect(fireEvent.keyDown(target, { ...key, repeat: true })).toBe(false);
    expect(fireEvent.keyUp(target, key)).toBe(false);

    expect(fireEvent.keyDown(target, key)).toBe(true);
    expect(fireEvent.keyUp(target, key)).toBe(true);
    expect(recorded()).toEqual([code]);
  });

  it('accepts a new press when the release of the recorded key never arrived', () => {
    setup(UNBOUND);
    const target = button('recording');
    fireEvent.keyDown(target, { code: 'Tab', key: 'Tab', metaKey: true });

    expect(fireEvent.keyDown(target, { code: 'Tab', key: 'Tab' })).toBe(true);
    expect(fireEvent.keyDown(target, { code: 'Tab', key: 'Tab', repeat: true })).toBe(true);
  });

  it('does not record the held key that started the recording', async () => {
    const { user, recorded } = setup(NEXT_PHASE);
    await user.click(button('addAnotherBinding'));

    fireEvent.keyDown(button('recording'), { code: 'Enter', key: 'Enter', repeat: true });

    expect(button('recording')).toBeInTheDocument();
    expect(recorded()).toEqual(['Tab', 'Ctrl+Space']);
  });
});
