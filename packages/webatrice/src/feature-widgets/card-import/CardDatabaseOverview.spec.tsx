import { useState } from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';

import { renderWithProviders } from '../../__test-utils__';

const hoisted = vi.hoisted(() => ({ useCardDatabaseOverview: vi.fn() }));

vi.mock('./useCardDatabaseOverview', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./useCardDatabaseOverview')>()),
  useCardDatabaseOverview: hoisted.useCardDatabaseOverview,
}));

import CardDatabaseOverview from './CardDatabaseOverview';

const source = (overrides = {}) => ({
  id: 'main',
  kind: 'main',
  fileName: 'cards.xml',
  origin: 'file',
  order: 0,
  importedAt: '2026-10-01T00:00:00.000Z',
  counts: { cards: 10, sets: 2, tokens: 0, formats: 1 },
  sourceVersion: '5.2.1',
  ...overrides,
});

const confirmButton = () => screen.getByRole('button', { name: 'CardDatabaseOverview.removeFile.confirm' });
const cancelButton = () => screen.getByRole('button', { name: 'Common.action.cancel' });

function makeHook(overrides = {}) {
  return {
    loading: false,
    busy: null,
    sources: [
      source(),
      source({ id: 'custom:01:cube.xml', kind: 'custom', fileName: 'cube.xml', sourceVersion: undefined }),
    ],
    summary: { cards: 10, sets: 2, tokens: 3, formats: 1 },
    lastUpdateCheck: undefined,
    message: null,
    unknownSets: [],
    reload: vi.fn(),
    addCustomFiles: vi.fn(),
    removeSource: vi.fn(),
    updateTokens: vi.fn(),
    updateSpoilers: vi.fn(),
    checkCardDatabase: vi.fn(),
    answerUnknownSets: vi.fn().mockResolvedValue(true),
    newSetsError: null,
    showUnknownSets: vi.fn(),
    ...overrides,
  };
}

describe('CardDatabaseOverview', () => {
  it('shows what is loaded, in load order, with versions', () => {
    hoisted.useCardDatabaseOverview.mockReturnValue(makeHook());
    renderWithProviders(<CardDatabaseOverview />);

    expect(screen.getByText('CardDatabaseOverview.summary')).toBeInTheDocument();
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows.map((r) => r.querySelector('td')?.firstChild?.textContent)).toEqual(['cards.xml', 'cube.xml']);
    expect(screen.getByText('CardDatabaseOverview.version')).toBeInTheDocument();
  });

  it('only lets custom sets and spoilers be removed', () => {
    const hook = makeHook();
    hoisted.useCardDatabaseOverview.mockReturnValue(hook);
    renderWithProviders(<CardDatabaseOverview />);

    const removes = screen.getAllByRole('button', { name: /CardDatabaseOverview.button.remove/ });
    expect(removes).toHaveLength(1);
    fireEvent.click(removes[0]);
    expect(hook.removeSource).not.toHaveBeenCalled();
    fireEvent.click(confirmButton());
    expect(hook.removeSource).toHaveBeenCalledWith('custom:01:cube.xml');
  });

  it('lets an earlier import be removed', () => {
    const hook = makeHook({ sources: [source({ id: 'legacy', kind: 'legacy', origin: 'migration' })] });
    hoisted.useCardDatabaseOverview.mockReturnValue(hook);
    renderWithProviders(<CardDatabaseOverview />);

    fireEvent.click(screen.getByRole('button', { name: /CardDatabaseOverview.button.remove/ }));
    fireEvent.click(confirmButton());
    expect(hook.removeSource).toHaveBeenCalledWith('legacy');
  });

  describe('removing one of several files', () => {
    const custom = (name: string) => source({ id: name, kind: 'custom', fileName: name });
    const remove = (name: string) => screen.getByRole('button', { name: `CardDatabaseOverview.button.remove ${name}` });

    // Like the real hook: busy at once, and the row goes when the removal ends.
    function renderFiles(names: string[], removes = true) {
      let finish = () => {};
      const removeSource = vi.fn();
      hoisted.useCardDatabaseOverview.mockImplementation(() => {
        const [files, setFiles] = useState(names);
        const [busy, setBusy] = useState<string | null>(null);
        return makeHook({
          sources: files.map(custom),
          busy,
          removeSource: (id: string) => {
            removeSource(id);
            setBusy('remove');
            finish = () => {
              setFiles(files.filter((name) => name !== id || !removes));
              setBusy(null);
            };
          },
        });
      });
      renderWithProviders(<div role="dialog" tabIndex={-1}><CardDatabaseOverview /></div>);
      return { removeSource, finish: () => act(() => finish()) };
    }

    it('asks first, starting on Cancel, and a double-click neither answers nor dismisses the question', () => {
      const { removeSource } = renderFiles(['a.xml', 'b.xml']);
      fireEvent.click(remove('a.xml'), { detail: 1 });
      const prompt = screen.getByRole('dialog', { name: 'CardDatabaseOverview.removeFile.title' });
      expect(cancelButton()).toHaveFocus();

      fireEvent.click(prompt.previousElementSibling!, { detail: 2 });
      fireEvent.click(confirmButton(), { detail: 2 });
      expect(prompt).toBeInTheDocument();
      expect(removeSource).not.toHaveBeenCalled();

      fireEvent.click(cancelButton());
      expect(prompt).not.toBeInTheDocument();
      expect(remove('a.xml')).toHaveFocus();
      expect(removeSource).not.toHaveBeenCalled();
    });

    it.each([
      ['the file that took its place', ['a.xml', 'b.xml', 'c.xml'], 'b.xml', 'c.xml'],
      ['the file before it when it was the last', ['a.xml', 'b.xml'], 'b.xml', 'a.xml'],
    ])('moves focus to %s', (_name, names, chosen, next) => {
      const { removeSource, finish } = renderFiles(names);
      fireEvent.click(remove(chosen));
      fireEvent.click(confirmButton());
      expect(removeSource.mock.calls).toEqual([[chosen]]);
      finish();
      expect(remove(next)).toHaveFocus();
    });

    it('moves focus to "Add custom sets/cards" when no removable file is left', () => {
      const { finish } = renderFiles(['a.xml']);
      fireEvent.click(remove('a.xml'));
      fireEvent.click(confirmButton());
      finish();
      expect(screen.getByRole('button', { name: 'CardDatabaseOverview.button.addCustom' })).toHaveFocus();
    });

    it('returns focus to the same file when it could not be removed', () => {
      const { finish } = renderFiles(['a.xml', 'b.xml'], false);
      fireEvent.click(remove('a.xml'));
      fireEvent.click(confirmButton());
      finish();
      expect(remove('a.xml')).toHaveFocus();
    });

    it('leaves focus alone if the player moved it while the file was being removed', () => {
      const { finish } = renderFiles(['a.xml', 'b.xml']);
      fireEvent.click(remove('a.xml'));
      fireEvent.click(confirmButton());
      const input = document.body.appendChild(document.createElement('input'));
      input.focus();
      finish();
      expect(input).toHaveFocus();
      input.remove();
    });
  });

  it('runs the database actions', () => {
    const hook = makeHook();
    hoisted.useCardDatabaseOverview.mockReturnValue(hook);
    renderWithProviders(<CardDatabaseOverview />);

    fireEvent.click(screen.getByRole('button', { name: 'CardDatabaseOverview.button.reload' }));
    fireEvent.click(screen.getByRole('button', { name: 'CardDatabaseOverview.button.updateTokens' }));
    fireEvent.click(screen.getByRole('button', { name: 'CardDatabaseOverview.button.updateSpoilers' }));
    fireEvent.click(screen.getByRole('button', { name: 'CardDatabaseOverview.button.checkCards' }));
    expect(hook.reload).toHaveBeenCalled();
    expect(hook.updateTokens).toHaveBeenCalled();
    expect(hook.updateSpoilers).toHaveBeenCalled();
    expect(hook.checkCardDatabase).toHaveBeenCalled();

    const file = new File(['<x/>'], 'cube.xml');
    fireEvent.change(screen.getByTestId('custom-set-input'), { target: { files: [file] } });
    expect(hook.addCustomFiles).toHaveBeenCalledWith([file]);
  });

  it('disables actions while one is running', () => {
    hoisted.useCardDatabaseOverview.mockReturnValue(makeHook({ busy: 'tokens' }));
    renderWithProviders(<CardDatabaseOverview />);
    expect(screen.getByRole('button', { name: 'CardDatabaseOverview.button.updateSpoilers' })).toBeDisabled();
  });

  it('asks about new sets and opens Manage Sets on "View sets"', async () => {
    const hook = makeHook({ unknownSets: ['NEO', 'DMU'] });
    hoisted.useCardDatabaseOverview.mockReturnValue(hook);
    const onViewSets = vi.fn();
    renderWithProviders(<CardDatabaseOverview onViewSets={onViewSets} />);

    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'CardDatabaseOverview.newSets.view' }));
    await waitFor(() => expect(onViewSets).toHaveBeenCalled());
    expect(hook.answerUnknownSets).toHaveBeenCalledWith('keep-disabled');
  });

  it('shows the outcome of the last action', () => {
    hoisted.useCardDatabaseOverview.mockReturnValue(makeHook({
      message: { severity: 'error', key: 'offline', params: { url: 'u' } },
    }));
    renderWithProviders(<CardDatabaseOverview />);
    expect(screen.getByText('CardDatabaseOverview.message.offline')).toBeInTheDocument();
  });

  it('explains an empty database', () => {
    hoisted.useCardDatabaseOverview.mockReturnValue(makeHook({ sources: [], summary: { cards: 0, sets: 0, tokens: 0, formats: 0 } }));
    renderWithProviders(<CardDatabaseOverview />);
    expect(screen.getByText('CardDatabaseOverview.empty')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'CardDatabaseOverview.button.reload' })).toBeDisabled();
  });
});
