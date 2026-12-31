import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import type { MockInstance } from 'vitest';

import { renderWithProviders } from '../../__test-utils__';

const hoisted = vi.hoisted(() => ({
  resolveUnknownSets: vi.fn(), reload: vi.fn(), scan: vi.fn(), save: vi.fn(),
  counts: { cards: 1, sets: 1, tokens: 0, formats: 0 },
}));
vi.mock('@app/services', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@app/services')>();
  return {
    ...actual,
    scanCardSourceFiles: hoisted.scan,
    saveCardSourceScan: hoisted.save,
    cardDatabaseService: {
      listSources: vi.fn(async () => [{
        id: 'main', kind: 'main', fileName: 'cards.xml', origin: 'file', order: 0,
        importedAt: '2026-10-01T00:00:00.000Z', counts: hoisted.counts,
      }]),
      summary: vi.fn(async () => hoisted.counts),
      getLastUpdateCheck: vi.fn(async () => undefined),
      resolveUnknownSets: hoisted.resolveUnknownSets,
      reload: hoisted.reload,
    },
  };
});

import CardDatabaseOverview from './CardDatabaseOverview';
import CardImportForm from './CardImportForm';

const { counts } = hoisted;
const button = (name: string) => screen.getByRole('button', { name });
const choose = (name: string) => {
  const control = button(`CardDatabaseOverview.newSets.${name}`);
  control.focus();
  fireEvent.click(control);
  return control;
};

async function askInOverview(onViewSets: () => void) {
  hoisted.reload.mockResolvedValue({ unknownSets: ['NEO'], summary: counts, allNewSetsEnabled: false });
  renderWithProviders(<CardDatabaseOverview onViewSets={onViewSets} />);
  fireEvent.click(await screen.findByRole('button', { name: 'CardDatabaseOverview.button.reload' }));
}

async function askInImport(onViewSets: () => void) {
  hoisted.scan.mockResolvedValue({
    sources: [{ name: 'cards.xml', kind: 'main', records: { cards: [], sets: [], tokens: [], formats: [] } }], skipped: [], failed: [],
  });
  hoisted.save.mockResolvedValue({ imported: [{ name: 'cards.xml' }], skipped: [], failed: [], unknownSets: ['NEO'], counts });
  const { container } = renderWithProviders(<CardImportForm onSubmit={vi.fn()} onViewSets={onViewSets} />);
  fireEvent.drop(container.querySelector('.cardImportForm-dropzone')!, { dataTransfer: { files: [new File(['x'], 'cards.xml')] } });
  fireEvent.click(await screen.findByRole('button', { name: 'CardImportForm.button.save' }));
}

let log: MockInstance<typeof console.error>;
beforeEach(() => {
  hoisted.resolveUnknownSets.mockReset();
  log = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => log.mockRestore());

describe.each([
  ['the overview', askInOverview],
  ['the import dialog', askInImport],
])('a new-sets answer that fails in %s', (_place, ask) => {
  it('keeps the question open with the reason and focus, and opens the sets only once saved', async () => {
    const onViewSets = vi.fn();
    const failure = new Error('IDBDatabase connection is closing');
    await ask(onViewSets);
    const prompt = await screen.findByRole('alertdialog');
    hoisted.resolveUnknownSets.mockRejectedValueOnce(failure);

    const view = choose('view');
    const alert = await screen.findByRole('alert');
    expect(prompt).toContainElement(alert);
    expect(alert).toHaveTextContent('CardDatabaseOverview.newSets.failed');
    expect(view).toHaveFocus();
    expect(onViewSets).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith('Could not save the answer about new sets', failure);

    hoisted.resolveUnknownSets.mockResolvedValueOnce(undefined);
    choose('view');
    await waitFor(() => expect(onViewSets).toHaveBeenCalledOnce());
    expect(hoisted.resolveUnknownSets.mock.calls).toEqual([['keep-disabled'], ['keep-disabled']]);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.body).not.toHaveFocus();
  });

  it.each([
    ['yesAlways', 'storageFullPartly'],
    ['yes', 'storageFull'],
    ['no', 'storageFull'],
  ])('says what a full browser may have saved after %s', async (choice, key) => {
    await ask(vi.fn());
    await screen.findByRole('alertdialog');
    hoisted.resolveUnknownSets.mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'));
    choose(choice);
    expect(await screen.findByRole('alert')).toHaveTextContent(`CardDatabaseOverview.message.${key}`);
  });

  it('ignores a second answer while the first is being saved', async () => {
    const onViewSets = vi.fn();
    await ask(onViewSets);
    await screen.findByRole('alertdialog');
    let finish!: () => void;
    hoisted.resolveUnknownSets.mockReturnValueOnce(new Promise<void>((resolve) => {
      finish = resolve;
    }));
    choose('yes');
    choose('view');
    await act(async () => finish());
    expect(hoisted.resolveUnknownSets.mock.calls).toEqual([['enable']]);
    expect(onViewSets).not.toHaveBeenCalled();
  });
});
