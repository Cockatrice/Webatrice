import { act, fireEvent, screen } from '@testing-library/react';

import { server } from '@cockatrice/datatrice';
import { create } from '@bufbuild/protobuf';
import { Response_DeckListSchema, ServerInfo_User_UserLevelFlag } from '@cockatrice/sockatrice/generated';
import { lookupCards } from '@app/services';

import { connectedState, createMockWebClient, makeUser, renderWithProviders } from '../../../__test-utils__';
import { MigrationDialog } from './MigrationDialog';

vi.mock('@app/services', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/services')>()),
  lookupCards: vi.fn(),
}));

const registered = {
  ...connectedState,
  server: {
    ...(connectedState.server as object),
    user: makeUser({ userLevel: ServerInfo_User_UserLevelFlag.IsRegistered }),
    backendDecks: create(Response_DeckListSchema, { root: {} }),
  },
} as typeof connectedState;

function setup(state = registered) {
  const onPasteInstead = vi.fn();
  const view = renderWithProviders(
    <MigrationDialog open onClose={() => {}} onPasteInstead={onPasteInstead} />,
    { preloadedState: state, webClient: createMockWebClient() },
  );
  const listed = (deckList = create(Response_DeckListSchema, { root: {} })) => {
    act(() => view.store.dispatch(server.Actions.backendDecks({ deckList })));
  };
  return { ...view, onPasteInstead, listed };
}

beforeEach(() => {
  vi.mocked(lookupCards).mockResolvedValue(new Map());
});

it('shows where desktop keeps its files for each system and lets the user paste instead', () => {
  const { onPasteInstead } = setup();
  fireEvent.click(screen.getByRole('radio', { name: 'DeckMigration.os.macos' }));
  expect(screen.getByText('~/Library/Application Support/Cockatrice/Cockatrice')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: 'DeckMigration.os.windows' }));
  expect(screen.getByText('%LOCALAPPDATA%\\Cockatrice\\Cockatrice')).toBeInTheDocument();
  expect(screen.queryByText('DeckMigration.guest')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'DeckMigration.source.paste' }));
  expect(onPasteInstead).toHaveBeenCalledOnce();
});

it('picks a folder and previews the decks it found', async () => {
  const { listed } = setup();
  const folderInput = screen.getByLabelText('DeckMigration.source.pickFolder') as HTMLInputElement;
  expect(folderInput).toHaveAttribute('webkitdirectory');
  const burn = new File(['4 Lightning Bolt'], 'burn.txt');
  Object.defineProperty(burn, 'webkitRelativePath', { value: 'Cockatrice/decks/Modern/burn.txt' });
  fireEvent.change(folderInput, { target: { files: [burn] } });
  listed();

  expect(await screen.findByText('burn')).toBeInTheDocument();
  expect(screen.getByText('Modern')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'DeckMigration.preview.import' })).toBeEnabled();
});

it('requires fresh consent for a public subfolder after a preview refresh or a selection change', async () => {
  const { listed, store, webClient } = setup();
  const burn = new File(['4 Lightning Bolt'], 'burn.txt');
  Object.defineProperty(burn, 'webkitRelativePath', { value: 'Cockatrice/decks/Modern/burn.txt' });
  fireEvent.change(screen.getByLabelText('DeckMigration.source.pickFolder'), { target: { files: [burn] } });
  const submit = await screen.findByRole('button', { name: 'DeckMigration.preview.import' });
  expect(submit).toBeDisabled();
  expect(webClient.request.session.deckList).toHaveBeenCalledOnce();
  const folders = (isPublic: boolean) => create(Response_DeckListSchema, {
    root: { items: [{ name: 'Imported from desktop', folder: { items: [{ name: 'Modern', folder: { isPublic } }] } }] },
  });
  listed(folders(false));
  expect(submit).toBeEnabled();
  listed(folders(true));
  const confirm = () => screen.getByRole('checkbox', { name: 'DeckMigration.preview.confirmPublic' });
  expect(screen.getByRole('alert')).toHaveTextContent('DeckMigration.preview.publicWarning');
  expect(screen.getByText('Imported from desktop/Modern')).toBeInTheDocument();
  expect(submit).toBeDisabled();
  fireEvent.click(confirm());
  expect(submit).toBeEnabled();
  listed(folders(true));
  expect(confirm()).not.toBeChecked();
  expect(submit).toBeDisabled();
  fireEvent.click(confirm());
  fireEvent.click(screen.getByRole('button', { name: 'DeckMigration.preview.none' }));
  expect(screen.queryByText('DeckMigration.preview.publicWarning')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'DeckMigration.preview.all' }));
  expect(confirm()).not.toBeChecked();
  fireEvent.click(confirm());
  fireEvent.change(screen.getByLabelText('DeckMigration.preview.destination'), { target: { value: 'Private' } });
  expect(screen.queryByText('DeckMigration.preview.publicWarning')).toBeNull();
  expect(submit).toBeEnabled();
  fireEvent.change(screen.getByLabelText('DeckMigration.preview.destination'), { target: { value: 'Imported from desktop' } });
  expect(submit).toBeDisabled();
  act(() => store.dispatch(server.Actions.deckVisibilityChanged({ folderPath: 'Imported from desktop/Modern', isPublic: false })));
  expect(submit).toBeEnabled();
  act(() => store.dispatch(server.Actions.deckVisibilityChanged({ folderPath: 'Imported from desktop', isPublic: true })));
  expect(submit).toBeDisabled();
  expect(confirm()).not.toBeChecked();
  expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
});

it('explains when all chosen paths are too long and recovers after shortening the destination', async () => {
  const { listed } = setup();
  const burn = new File(['4 Lightning Bolt'], 'burn.txt');
  const part = '界'.repeat(26);
  Object.defineProperty(burn, 'webkitRelativePath', { value: `Cockatrice/decks/${part}/${part}/${part}/burn.txt` });
  fireEvent.change(screen.getByLabelText('DeckMigration.source.pickFolder'), { target: { files: [burn] } });
  listed();
  expect(await screen.findByText('Decks.folderPathTooLong')).toBeInTheDocument();
  const submit = screen.getByRole('button', { name: 'DeckMigration.preview.import' });
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByLabelText('DeckMigration.preview.destination'), { target: { value: 'New' } });
  expect(screen.queryByText('Decks.folderPathTooLong')).toBeNull();
  expect(submit).toBeEnabled();
});

it('explains that decks need a registered account', () => {
  setup(connectedState);
  expect(screen.getByText('DeckMigration.guest')).toBeInTheDocument();
});

it('lists the lines a deck file had that could not be read', async () => {
  setup();
  const burn = new File(['4 Lightning Bolt\n==== junk ===='], 'burn.txt');
  Object.defineProperty(burn, 'webkitRelativePath', { value: 'Cockatrice/decks/burn.txt' });
  fireEvent.change(screen.getByLabelText('DeckMigration.source.pickFolder'), { target: { files: [burn] } });

  expect(await screen.findByText('DeckMigration.preview.ignored')).toBeInTheDocument();
  expect(screen.getByText('==== junk ====')).toBeInTheDocument();
});

describe('when Scryfall gives no answer', () => {
  const NOTICE = 'DeckImport.lookup.failed';
  const importButton = () => screen.findByRole('button', { name: 'DeckMigration.preview.import' });
  const pick = (...files: Array<[path: string, text: string]>) => {
    fireEvent.change(screen.getByLabelText('DeckMigration.source.pickFolder'), { target: { files: files.map(([path, text]) => {
      const file = new File([text], path.split('/').pop()!);
      Object.defineProperty(file, 'webkitRelativePath', { value: `Cockatrice/${path}` });
      return file;
    }) } });
  };
  const BURN: [string, string] = ['decks/burn.txt', '4 Lightning Bolt'];

  beforeEach(() => {
    vi.mocked(lookupCards).mockResolvedValue(new Map([
      ['Lightning Bolt', { found: false, source: 'unknown', name: 'Lightning Bolt', printings: [], failure: 'failed' }],
      ['Negate', { found: true, source: 'scryfall', name: 'Negate', colors: ['U'], printings: [] }],
    ]));
  });

  const GUEST_IMPORTS: Array<[name: string, extra: Array<[string, string]>, enabled: boolean]> = [
    ['decks only', [], false],
    ['decks and a replay', [['replays/replay_1.cor', 'x']], true],
    ['decks and a custom set', [['customsets/local.xml', 'x']], true],
  ];
  it.each(GUEST_IMPORTS)('never tells a guest to import the decks anyway: %s', async (_, files, enabled) => {
    setup(connectedState);
    pick(BURN, ...files);
    expect(((await importButton()) as HTMLButtonElement).disabled).toBe(!enabled);
    expect(screen.getByText('DeckMigration.guest')).toBeInTheDocument();
    expect(screen.getByText('DeckMigration.preview.unchecked')).toBeInTheDocument();
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Decks.retry' })).toBeNull();
  });

  it('waits for the deck list before offering a retry, and stops offering it if the list fails', async () => {
    const { listed, store } = setup();
    pick(BURN);
    expect(await importButton()).toBeDisabled();
    expect(screen.queryByText(NOTICE)).toBeNull();
    listed();
    expect(screen.getByText(NOTICE)).toBeInTheDocument();
    expect(await importButton()).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Common.action.back' }));
    pick(BURN);
    await importButton();
    act(() => store.dispatch(server.Actions.deckListFailed({ responseCode: 3 })));
    expect(screen.getByText('DeckMigration.listFailed')).toBeInTheDocument();
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('shows the notice only while a deck with unchecked cards is selected', async () => {
    const { listed } = setup();
    pick(BURN, ['decks/counter.txt', '2 Negate']);
    await importButton();
    listed();
    expect(screen.getByText(NOTICE)).toBeInTheDocument();
    const burn = screen.getByRole('checkbox', { name: 'burn' });
    fireEvent.click(burn);
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(screen.getByText('DeckMigration.preview.unchecked')).toBeInTheDocument();
    expect(await importButton()).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'DeckMigration.preview.none' }));
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(await importButton()).toBeDisabled();
    fireEvent.click(burn);
    expect(screen.getByText(NOTICE)).toBeInTheDocument();
  });

  it('still needs consent for a public folder, and a retry does not change that answer', async () => {
    const { listed } = setup();
    pick(BURN);
    await importButton();
    listed(create(Response_DeckListSchema, { root: { items: [{ name: 'Imported from desktop', folder: { isPublic: true } }] } }));
    expect(screen.getByText(NOTICE)).toBeInTheDocument();
    const confirm = screen.getByRole('checkbox', { name: 'DeckMigration.preview.confirmPublic' });
    for (const confirmed of [false, true]) {
      if (confirmed) {
        fireEvent.click(confirm);
      }
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Decks.retry' })));
      expect(screen.queryAllByRole('checkbox', { name: 'DeckMigration.preview.confirmPublic', checked: true }))
        .toHaveLength(confirmed ? 1 : 0);
      expect(((await importButton()) as HTMLButtonElement).disabled).toBe(!confirmed);
    }
  });
});
