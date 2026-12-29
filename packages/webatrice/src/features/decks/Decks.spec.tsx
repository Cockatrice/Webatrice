import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { create } from '@bufbuild/protobuf';
import { getKnownHosts } from '@app/feature-widgets/known-hosts';
import { server } from '@cockatrice/datatrice';
import {
  Response_DeckListSchema,
  Response_DeckShareCreateSchema,
  Response_ResponseCode,
  ServerInfo_DeckStorage_FileSchema,
  ServerInfo_DeckStorage_FolderSchema,
  ServerInfo_DeckStorage_TreeItemSchema,
  ServerInfo_User_UserLevelFlag,
} from '@cockatrice/sockatrice/generated';
import { WebsocketTypes } from '@cockatrice/sockatrice/types';
import userEvent from '@testing-library/user-event';
import { useNavigate } from 'react-router-dom';

import { ShortcutProvider } from '@app/feature-widgets/shortcuts';

import { renderWithProviders, connected31State, connectedState, disconnectedState, makeUser } from '../../__test-utils__';
import Decks from './Decks';
import { hasUnloadRisk } from '../../services/unloadGuard';
import { deckPathSiblings, privatePath, similarDeckFolders } from './fixtures/deckPathSiblings';
import type { DecksLocationState } from './deckShortcuts';

const prefetchMocks = vi.hoisted(() => ({
  hook: vi.fn(() => vi.fn()),
}));

vi.mock('@app/services', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/services')>()),
  lookupCards: vi.fn(async () => new Map()),
}));

vi.mock('../../RoutePrefetch', () => ({
  useDeckEditorRoutePrefetch: prefetchMocks.hook,
}));

beforeEach(async () => {
  await getKnownHosts();
});

// Piece 2 coverage: smoke-test the new MyDecks list. Full RTL
// coverage (create/delete flows, useReduxEffect navigation) lives in
// integration tests to be added alongside Piece 3.
describe('Decks (MyDecks page)', () => {
  it.each(['create', 'import'])('explains a blocked %s before submission', (operation) => {
    const { store, webClient } = renderWithProviders(<Decks />, {
      route: `/decks?folder=${encodeURIComponent(privatePath)}`, preloadedState: connected31State,
    });
    act(() => store.dispatch(server.Actions.backendDecks({ deckList: deckPathSiblings() })));
    if (operation === 'create') {
      fireEvent.click(screen.getByRole('button', { name: 'Decks.list.newDeck' }));
    } else {
      fireEvent.click(screen.getByRole('button', { name: 'ImportMenu.import' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'ImportMenu.pasteOrOpen' }));
    }
    expect(screen.getByRole('dialog')).toHaveTextContent('Decks.folderPathTooLong');
    expect(screen.queryByText('DeckImport.error.notConnected')).toBeNull();
    expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
  });

  it('keeps pasted text and unload protection when the selected folder becomes ambiguous', () => {
    const { store, webClient } = renderWithProviders(<Decks />, {
      route: '/decks?folder=w%C3%B3rk', preloadedState: connected31State,
    });
    const initial = similarDeckFolders();
    initial.root!.items.shift();
    act(() => store.dispatch(server.Actions.backendDecks({ deckList: initial })));
    fireEvent.click(screen.getByRole('button', { name: 'ImportMenu.import' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'ImportMenu.pasteOrOpen' }));
    const input = screen.getByRole('textbox', { name: 'ImportDeckDialog.decklist' });
    fireEvent.change(input, { target: { value: '4 Lightning Bolt' } });
    expect(hasUnloadRisk()).toBe(true);
    act(() => store.dispatch(server.Actions.backendDecks({ deckList: similarDeckFolders() })));
    expect(screen.getByRole('alert')).toHaveTextContent('Decks.folderPathAmbiguous');
    expect(screen.getByRole('textbox', { name: 'ImportDeckDialog.decklist' })).toHaveValue('4 Lightning Bolt');
    expect(screen.getByRole('button', { name: 'ImportDeckDialog.next' })).toBeDisabled();
    expect(hasUnloadRisk()).toBe(true);
    act(() => store.dispatch(server.Actions.backendDecks({ deckList: initial })));
    expect(screen.getByRole('button', { name: 'ImportDeckDialog.next' })).toBeEnabled();
    expect(input).toHaveValue('4 Lightning Bolt');
    expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
  });

  it('registers deck editor idle prefetch on mount', () => {
    renderWithProviders(<Decks />, { preloadedState: connectedState });
    expect(prefetchMocks.hook).toHaveBeenCalled();
  });

  it('renders the page header + New Deck button when connected', () => {
    renderWithProviders(<Decks />, { preloadedState: connectedState });
    expect(screen.getByRole('heading', { name: 'Decks.list.title' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Decks.list.newDeck/ }).length).toBeGreaterThan(0);
  });

  it('shows the loading state while backendDecks is null', () => {
    renderWithProviders(<Decks />, { preloadedState: connectedState });
    expect(screen.getByText('Decks.list.loading')).toBeInTheDocument();
  });

  it('replaces the spinner with the failure reason when the deck list fails', () => {
    const { store } = renderWithProviders(<Decks />, { preloadedState: connectedState });
    act(() => {
      store.dispatch(server.Actions.deckListFailed({
        responseCode: Response_ResponseCode.RespNotConnected,
        failure: WebsocketTypes.CommandFailure.Timeout,
      }));
    });
    expect(screen.queryByText('Decks.list.loading')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('CommandFailure.timeout');
  });

  it('shows the generic list error for a server rejection, and Retry re-requests the list', () => {
    const { store, webClient } = renderWithProviders(<Decks />, { preloadedState: connectedState });
    vi.mocked(webClient.request.session.deckList).mockClear();
    act(() => {
      store.dispatch(server.Actions.deckListFailed({ responseCode: Response_ResponseCode.RespInternalError }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Decks.listError');

    fireEvent.click(screen.getByRole('button', { name: /Decks.retry/ }));
    expect(webClient.request.session.deckList).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Decks.list.loading')).toBeInTheDocument();
  });

  it('blocks a cached migration during refresh, reports failure and retries without losing the preview', async () => {
    const { store, webClient } = renderWithProviders(<Decks />, {
      preloadedState: {
        ...connected31State,
        server: {
          ...connected31State.server!,
          user: makeUser({ userLevel: ServerInfo_User_UserLevelFlag.IsRegistered }),
          backendDecks: create(Response_DeckListSchema, { root: {} }),
        },
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Decks.list.refreshLabel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Decks.list.emptyFromDesktop' }));
    fireEvent.change(screen.getByLabelText('DeckMigration.source.pickFiles'), {
      target: { files: [new File(['4 Lightning Bolt'], 'burn.txt')] },
    });
    const submit = await screen.findByRole('button', { name: 'DeckMigration.preview.import' });
    expect(submit).toBeDisabled();
    expect(webClient.request.session.deckList).toHaveBeenCalledOnce();
    act(() => store.dispatch(server.Actions.deckListFailed({ responseCode: Response_ResponseCode.RespInternalError })));
    expect(screen.getByText('Decks.listError')).toBeInTheDocument();
    expect(screen.getByText('DeckMigration.listFailed')).toBeInTheDocument();
    expect(submit).toBeDisabled();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Decks.retry' }));
    expect(webClient.request.session.deckList).toHaveBeenCalledTimes(2);
    expect(submit).toBeDisabled();
    act(() => store.dispatch(server.Actions.backendDecks({ deckList: create(Response_DeckListSchema, { root: {} }) })));
    expect(screen.queryByText('Decks.listError')).toBeNull();
    expect(submit).toBeEnabled();
    expect(webClient.request.session.deckNewDir).not.toHaveBeenCalled();
    expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
  });

  it('still renders the page shell when disconnected (AuthGuard does not blank the page)', () => {
    renderWithProviders(<Decks />, { preloadedState: disconnectedState });
    expect(screen.getByRole('heading', { name: 'Decks.list.title' })).toBeInTheDocument();
  });
});

describe('single deck uploads into a folder', () => {
  const path = 'Collection/Testing';
  function setup() {
    function Screen() {
      const navigate = useNavigate();
      return <><button onClick={() => navigate('/decks')}>Go to root</button><Decks /></>;
    }
    const view = renderWithProviders(<Screen />, { route: '/decks?folder=Collection%2FTesting', preloadedState: connected31State });
    const listed = (isPublic: boolean) => {
      act(() => view.store.dispatch(server.Actions.backendDecks({ deckList: create(Response_DeckListSchema, {
        root: { items: [{ name: 'Collection', folder: { isPublic, items: [{ name: 'Testing', folder: {} }] } }] },
      }) })));
    };
    listed(false);
    return { ...view, listed };
  }
  const confirm = () => screen.getByRole('checkbox', { name: 'Decks.confirmPublic' });
  const openImportMenu = () => fireEvent.click(screen.getByRole('button', { name: 'ImportMenu.import' }));

  it('preserves pasted text through a failed refresh from the desktop handoff, then requires public consent', async () => {
    const { webClient, store, listed } = setup();
    openImportMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'ImportMenu.fromCockatrice' }));
    fireEvent.click(screen.getByRole('button', { name: 'DeckMigration.source.paste' }));
    expect(webClient.request.session.deckList).toHaveBeenCalledTimes(2);
    const input = screen.getByLabelText('ImportDeckDialog.decklist');
    fireEvent.change(input, { target: { value: '2 Forest' } });
    act(() => store.dispatch(server.Actions.deckListFailed({ responseCode: 3 })));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('alert')).toHaveTextContent('Decks.listError');
    expect(input).toHaveValue('2 Forest');
    expect(hasUnloadRisk()).toBe(true);
    fireEvent.click(dialog.getByRole('button', { name: 'Decks.retry' }));
    expect(webClient.request.session.deckList).toHaveBeenCalledTimes(3);
    expect(input).toHaveValue('2 Forest');
    fireEvent.click(dialog.getByRole('button', { name: 'ImportDeckDialog.next' }));
    const submit = await dialog.findByRole('button', { name: 'ImportDeckDialog.importCards' });
    expect(submit).toBeDisabled();
    listed(true);
    expect(dialog.getByText(path)).toBeInTheDocument();
    expect(submit).toBeDisabled();
    fireEvent.click(confirm());
    expect(submit).toBeEnabled();
    listed(true);
    expect(confirm()).not.toBeChecked();
    expect(submit).toBeDisabled();
    fireEvent.click(confirm());
    fireEvent.click(dialog.getByRole('button', { name: 'Common.action.back' }));
    fireEvent.click(dialog.getByRole('button', { name: 'ImportDeckDialog.next' }));
    const resubmit = await dialog.findByRole('button', { name: 'ImportDeckDialog.importCards' });
    expect(resubmit).toBeDisabled();
    expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
    fireEvent.click(confirm());
    fireEvent.click(resubmit);
    expect(webClient.request.session.deckUpload).toHaveBeenCalledExactlyOnceWith(
      path, 0, expect.stringContaining('Forest'), undefined, expect.any(String), expect.any(String),
    );
    const requestId = vi.mocked(webClient.request.session.deckUpload).mock.calls[0][5];
    act(() => store.dispatch(server.Actions.deckUploadFailed({ path, requestId, responseCode: 3 })));
    expect(dialog.getByRole('alert')).toHaveTextContent('Decks.uploadFailed');
    expect(hasUnloadRisk()).toBe(true);
    expect(dialog.getByRole('button', { name: 'ImportDeckDialog.importCards' })).toBeDisabled();
    listed(true);
    expect(confirm()).not.toBeChecked();
    fireEvent.click(dialog.getByRole('button', { name: 'Common.action.back' }));
    expect(dialog.getByLabelText('ImportDeckDialog.decklist')).toHaveValue('2 Forest');
    expect(dialog.queryByText('Decks.uploadFailed')).toBeNull();
  });

  it('keeps a file under review when the destination turns public, and allows a private destination without consent', async () => {
    const { webClient, listed, store } = setup();
    openImportMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'ImportMenu.pasteOrOpen' }));
    listed(false);
    fireEvent.change(screen.getByLabelText('ImportDeckDialog.uploadFile', { selector: 'input' }), {
      target: { files: [new File(['2 Forest'], 'trees.txt')] },
    });
    const submit = await screen.findByRole('button', { name: 'ImportDeckDialog.importCards' });
    expect(submit).toBeEnabled();
    act(() => store.dispatch(server.Actions.deckVisibilityChanged({ folderPath: path, isPublic: true })));
    expect(confirm()).not.toBeChecked();
    fireEvent.click(submit);
    expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
    listed(false);
    expect(screen.queryByText('Decks.confirmPublic')).toBeNull();
    expect(screen.getByText('trees.txt')).toBeInTheDocument();
    fireEvent.click(submit);
    const [target, , , , , requestId] = vi.mocked(webClient.request.session.deckUpload).mock.calls[0];
    expect(target).toBe(path);
    act(() => store.dispatch(server.Actions.deckUploadFailed({ path, requestId: 'other', responseCode: 3 })));
    expect(screen.getByText('ImportDeckDialog.importing')).toBeInTheDocument();
    expect(screen.queryByText('ImportDeckDialog.importCards')).toBeNull();
    act(() => store.dispatch(server.Actions.deckUploadFailed({ path, requestId, responseCode: 3 })));
    expect(screen.getByText('trees.txt')).toBeInTheDocument();
    expect(screen.getByText('Decks.checkingFolder')).toBeInTheDocument();
    const retry = screen.getByRole('button', { name: 'ImportDeckDialog.importCards' });
    expect(retry).toBeDisabled();
    listed(true);
    expect(retry).toBeDisabled();
    expect(confirm()).not.toBeChecked();
    fireEvent.click(confirm());
    fireEvent.click(retry);
    const uploads = vi.mocked(webClient.request.session.deckUpload).mock.calls;
    expect(uploads).toHaveLength(2);
    expect(uploads[1].slice(0, 5)).toEqual(uploads[0].slice(0, 5));
    expect(uploads[1][5]).not.toEqual(requestId);
    act(() => store.dispatch(server.Actions.deckUploadFailed({ path, requestId, responseCode: 3 })));
    expect(screen.getByText('ImportDeckDialog.importing')).toBeInTheDocument();
    act(() => store.dispatch(server.Actions.deckUploadFailed({ path, requestId: uploads[1][5], responseCode: 3 })));
    expect(screen.getByText('trees.txt')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Go to root'));
    expect(screen.getByText('Decks.folderUnavailable')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ImportDeckDialog.importCards' })).toBeDisabled();
    expect(uploads).toHaveLength(2);
  });

  it('forgets a closed review and ignores its late success while a new review is open', async () => {
    const { webClient, store, listed } = setup();
    const open = () => {
      openImportMenu();
      fireEvent.click(screen.getByRole('menuitem', { name: 'ImportMenu.pasteOrOpen' }));
      listed(false);
    };
    open();
    fireEvent.change(screen.getByLabelText('ImportDeckDialog.decklist'), { target: { value: '2 Forest' } });
    fireEvent.click(screen.getByRole('button', { name: 'ImportDeckDialog.next' }));
    fireEvent.click(await screen.findByRole('button', { name: 'ImportDeckDialog.importCards' }));
    const requestId = vi.mocked(webClient.request.session.deckUpload).mock.calls[0][5];
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(hasUnloadRisk()).toBe(true);
    open();
    expect(screen.getByLabelText('ImportDeckDialog.decklist')).toHaveValue('');
    act(() => store.dispatch(server.Actions.deckUpload({
      path, requestId, treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 99, name: 'DeckImport.defaultName' }),
    })));
    expect(hasUnloadRisk()).toBe(false);
    expect(screen.getByLabelText('ImportDeckDialog.decklist')).toHaveValue('');
    expect(screen.queryByText('Decks.folderUnavailable')).toBeNull();
    fireEvent.change(screen.getByLabelText('ImportDeckDialog.decklist'), { target: { value: '1 Island' } });
    act(() => store.dispatch(server.Actions.clearStore()));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(hasUnloadRisk()).toBe(false);
    expect(webClient.request.session.deckUpload).toHaveBeenCalledOnce();
  });

  it('blocks Enter on a new deck until the inherited visibility has been acknowledged for this name', () => {
    const { webClient, listed } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Decks.list.newDeck' }));
    const input = screen.getByPlaceholderText('CreateDeckDialog.namePlaceholder');
    const submit = screen.getByRole('button', { name: 'Common.action.create' });
    fireEvent.change(input, { target: { value: 'Test deck' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(submit).toBeDisabled();
    listed(true);
    expect(screen.getByText(path)).toBeInTheDocument();
    expect(input).toHaveValue('Test deck');
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.click(confirm());
    expect(submit).toBeEnabled();
    fireEvent.change(input, { target: { value: 'My deck' } });
    expect(submit).toBeDisabled();
    expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
    fireEvent.click(confirm());
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(webClient.request.session.deckUpload).toHaveBeenCalledExactlyOnceWith(
      path, 0, expect.stringContaining('My deck'), undefined, undefined, expect.any(String),
    );
  });
});

describe('Decks sharing (Servatrice 3.1)', () => {
  const storage = create(Response_DeckListSchema, {
    root: create(ServerInfo_DeckStorage_FolderSchema, {
      items: [
        create(ServerInfo_DeckStorage_TreeItemSchema, {
          id: 3, name: 'Burn', file: create(ServerInfo_DeckStorage_FileSchema, { creationTime: 1, isPublic: true }),
        }),
        create(ServerInfo_DeckStorage_TreeItemSchema, {
          id: 11, name: 'Cube',
          folder: create(ServerInfo_DeckStorage_FolderSchema, {
            items: [
              create(ServerInfo_DeckStorage_TreeItemSchema, { id: 4, name: 'Elves', file: create(ServerInfo_DeckStorage_FileSchema, {}) }),
            ],
          }),
        }),
      ],
    }),
  });

  function deckAction(item: string, index = 0) {
    fireEvent.click(screen.getAllByRole('button', { name: 'DeckActionsMenu.more' })[index]);
    fireEvent.click(screen.getByRole('menuitem', { name: item }));
  }

  function folderAction(folder: string, item: string) {
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${folder}`) }));
    fireEvent.click(screen.getByRole('button', { name: 'DeckGridToolbar.folderActions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: item }));
  }

  function renderLoaded(preloadedState = connected31State) {
    const rendered = renderWithProviders(<Decks />, { preloadedState });
    act(() => {
      rendered.store.dispatch(server.Actions.backendDecks({ deckList: storage }));
    });
    return rendered;
  }

  it.each(['pending', 'replaced', 'expanded'])('requires a fresh delete review if the tree is %s', async (change) => {
    const { webClient, store } = renderLoaded();
    folderAction('Cube', 'DeckFolders.deleteFolder');
    expect(screen.getByRole('button', { name: 'DeleteFolder.delete' })).toBeEnabled();
    if (change === 'pending') {
      fireEvent.click(screen.getByRole('button', { name: 'Decks.list.refreshLabel' }));
    } else {
      const items = [{ id: 5, name: 'New deck', file: {} }];
      if (change === 'expanded') {
        items.push({ id: 4, name: 'Elves', file: {} });
      }
      const deckList = create(Response_DeckListSchema, { root: { items: [{ name: 'Cube', folder: { items } }] } });
      act(() => store.dispatch(server.Actions.backendDecks({ deckList })));
    }
    expect(screen.queryByRole('button', { name: 'DeleteFolder.delete' })).toBeNull();
    expect(screen.getByText('Decks.folderChanged')).toBeInTheDocument();
    expect(webClient.request.session.deckDelDir).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^ok$/i }));
    if (change === 'pending') {
      act(() => store.dispatch(server.Actions.backendDecks({ deckList: storage })));
    }
    fireEvent.click(await screen.findByRole('button', { name: 'DeckGridToolbar.folderActions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'DeckFolders.deleteFolder' }));
    fireEvent.click(screen.getByRole('button', { name: 'DeleteFolder.delete' }));
    expect(webClient.request.session.deckDelDir).toHaveBeenCalledExactlyOnceWith('Cube');
  });

  it.each(['create', 'share'])('keeps a folder %s form through failed refresh and retry', async (operation) => {
    const { webClient, store } = renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Decks.list.refreshLabel' }));
    const creating = operation === 'create';
    if (creating) {
      fireEvent.click(screen.getByRole('button', { name: /^Cube/ }));
      fireEvent.click(screen.getByRole('button', { name: /DeckFolders.newFolder/ }));
    } else {
      folderAction('Cube', 'DeckGridToolbar.shareFolder');
    }
    const dialog = within(screen.getByRole('dialog'));
    const input = dialog.getByRole('textbox');
    const submit = dialog.getByRole('button', { name: creating ? 'CreateFolder.create' : 'DeckSharing.create' });
    fireEvent.change(input, { target: { value: 'My cube' } });
    expect(submit).toBeDisabled();
    act(() => store.dispatch(server.Actions.deckListFailed({ responseCode: 3 })));
    expect(input).toHaveValue('My cube');
    expect(submit).toBeDisabled();
    fireEvent.click(dialog.getByRole('button', { name: 'Decks.retry' }));
    expect(submit).toBeDisabled();
    expect(webClient.request.session.deckShareCreate).not.toHaveBeenCalled();
    expect(webClient.request.session.deckNewDir).not.toHaveBeenCalled();
    const fresh = create(Response_DeckListSchema, { root: { items: [
      { id: 11, name: 'Cube', folder: { items: [{ id: 4, name: 'Elves', file: {} }, { name: 'Nested', folder: {} }] } },
    ] } });
    act(() => store.dispatch(server.Actions.backendDecks({ deckList: fresh })));
    expect(input).toHaveValue('My cube');
    fireEvent.click(submit);
    if (creating) {
      await waitFor(() => expect(webClient.request.session.deckNewDir).toHaveBeenCalledExactlyOnceWith('Cube', 'My cube'));
    } else {
      await waitFor(() => expect(webClient.request.session.deckShareCreate).toHaveBeenCalledExactlyOnceWith(
        { name: 'My cube', items: [{ deckId: 4, colorIdentity: '' }] }, expect.any(String),
      ));
    }
  });

  it('shares a stored deck by id under desktop\'s default name', async () => {
    const { webClient } = renderLoaded();
    deckAction('DeckActionsMenu.share');
    expect(screen.getByRole('textbox', { name: 'DeckSharing.nameLabel' })).toHaveValue('DeckSharing.defaultDecksName');
    fireEvent.click(screen.getByRole('button', { name: /DeckSharing.create/ }));
    await waitFor(() => expect(webClient.request.session.deckShareCreate).toHaveBeenCalledWith({
      name: 'DeckSharing.defaultDecksName',
      items: [{ deckId: 3 }],
    }, expect.any(String)));
  });

  it('drops a share answered after the dialog was cancelled: nothing is copied', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { store, webClient } = renderLoaded();
    deckAction('DeckActionsMenu.share');
    fireEvent.click(screen.getByRole('button', { name: /DeckSharing.create/ }));
    await waitFor(() => expect(webClient.request.session.deckShareCreate).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'DeckSharing.cancel' }));

    await act(async () => {
      store.dispatch(server.Actions.deckShareCreated({
        requestId: vi.mocked(webClient.request.session.deckShareCreate).mock.calls.at(-1)![1],
        share: create(Response_DeckShareCreateSchema, { token: 'late' }),
      }));
    });
    expect(writeText).not.toHaveBeenCalled();
  });

  it.each(['folder', 'replacement', 'addition'])('requires a new folder review after a refreshed %s', async (change) => {
    const user = userEvent.setup();
    const { webClient, store } = renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Decks.list.refreshLabel' }));
    folderAction('Cube', 'DeckGridToolbar.shareFolder');
    const dialog = within(screen.getByRole('dialog'));
    const submit = dialog.getByRole('button', { name: 'DeckSharing.create' });
    expect(submit).toBeDisabled();
    const items = [{ id: change === 'replacement' ? 8 : 4, name: 'Elves', file: {} }];
    if (change === 'addition') {
      items.push({ id: 7, name: 'Private', file: {} });
    }
    const deckList = create(Response_DeckListSchema, { root: { items: [
      { id: change === 'folder' ? 12 : 11, name: 'Cube', folder: { items } },
    ] } });
    act(() => store.dispatch(server.Actions.backendDecks({ deckList })));
    expect(submit).toBeDisabled();
    expect(dialog.getByRole('alert')).toHaveTextContent('Decks.shareFolderChanged');
    await user.click(dialog.getByRole('textbox'));
    await user.keyboard('{Enter}');
    fireEvent.submit(submit.closest('form')!);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(webClient.request.session.deckShareCreate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'DeckGridToolbar.folderActions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'DeckGridToolbar.shareFolder' }));
    const review = within(screen.getByRole('dialog'));
    expect(review.getByText('Cube')).toBeVisible();
    expect(review.getAllByRole('listitem')).toHaveLength(items.length);
    await user.click(review.getByRole('textbox'));
    await user.keyboard('{Enter}');
    await waitFor(() => expect(webClient.request.session.deckShareCreate).toHaveBeenCalledExactlyOnceWith({
      name: 'DeckSharing.defaultDecksName', items: items.map(({ id }) => ({ deckId: id, colorIdentity: '' })),
    }, expect.any(String)));
  });

  it('keeps the pending result visible if a folder changes after submitting the reviewed IDs', async () => {
    const { webClient, store } = renderLoaded();
    folderAction('Cube', 'DeckGridToolbar.shareFolder');
    fireEvent.click(screen.getByRole('button', { name: /DeckSharing.create/ }));
    await waitFor(() => expect(webClient.request.session.deckShareCreate).toHaveBeenCalledWith({
      name: 'DeckSharing.defaultDecksName',
      items: [{ deckId: 4, colorIdentity: '' }],
    }, expect.any(String)));
    act(() => store.dispatch(server.Actions.backendDecks({ deckList: create(Response_DeckListSchema, { root: {} }) })));
    expect(screen.queryByText('Decks.shareFolderChanged')).toBeNull();
    expect(screen.getByRole('button', { name: 'DeckSharing.create' })).toBeDisabled();
    await act(async () => {
      store.dispatch(server.Actions.deckShareCreated({
        requestId: vi.mocked(webClient.request.session.deckShareCreate).mock.calls[0][1],
        share: create(Response_DeckShareCreateSchema, { token: 'mycube', itemCount: 1 }),
      }));
    });
    expect(screen.getByDisplayValue(/#share=mycube&/)).toHaveAccessibleName('DeckSharing.linkLabel');
  });

  it('publishes and unpublishes, and reports a rejected change', () => {
    const { webClient, store } = renderLoaded();
    expect(screen.getByText('DeckSharing.public')).toBeInTheDocument();
    deckAction('DeckActionsMenu.makePrivate');
    folderAction('Cube', 'DeckGridToolbar.makeFolderPublic');
    expect(vi.mocked(webClient.request.session.deckSetVisibility).mock.calls).toEqual([
      [{ deckId: 3, isPublic: false }],
      [{ folderPath: 'Cube', isPublic: true }],
    ]);

    act(() => {
      store.dispatch(server.Actions.sessionCommandFailed({ command: 'deckSetVisibility', target: 'Cube', responseCode: 11 }));
    });
    expect(screen.getByText('DeckSharing.visibilityFailed')).toBeInTheDocument();
  });

  it('lists the user\'s share links on request', () => {
    const { webClient } = renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: /DeckShareLinks.open/ }));
    expect(webClient.request.session.deckShareListMine).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog', { name: 'DeckShareLinks.title' })).toBeInTheDocument();
  });

  it('offers none of it on a 3.0 server', () => {
    renderLoaded(connectedState);
    fireEvent.click(screen.getAllByRole('button', { name: 'DeckActionsMenu.more' })[0]);
    expect(screen.getByRole('menuitem', { name: 'DeckActionsMenu.rename' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'DeckActionsMenu.share' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: /DeckActionsMenu.make/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /DeckShareLinks.open/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /OpenShareLink.open/ })).toBeNull();
  });
});

describe('Decks shortcuts', () => {
  it('opens the create dialog on New Deck (Ctrl+Alt+N) and the import dialog on Load Deck (Ctrl+O)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ShortcutProvider><Decks /></ShortcutProvider>, { preloadedState: connectedState, route: '/decks' });

    await user.keyboard('{Control>}{Alt>}n{/Alt}{/Control}');
    expect(screen.getByRole('dialog', { name: 'CreateDeckDialog.title' })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    await user.keyboard('{Control>}o{/Control}');
    expect(screen.getByRole('dialog', { name: 'ImportDeckDialog.title' })).toBeInTheDocument();
  });

  it('opens the dialog the editor asked for on arrival', async () => {
    function EditorShortcut() {
      const navigate = useNavigate();
      const state: DecksLocationState = { open: 'import' };
      return <button type="button" onClick={() => navigate('/decks', { state })}>Load deck</button>;
    }
    renderWithProviders(<><EditorShortcut /><Decks /></>, { preloadedState: connectedState, route: '/decks' });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Load deck' }));
    expect(await screen.findByRole('dialog', { name: 'ImportDeckDialog.title' })).toBeInTheDocument();
  });
});

describe('Decks delete focus', () => {
  const storage = create(Response_DeckListSchema, {
    root: create(ServerInfo_DeckStorage_FolderSchema, {
      items: [
        create(ServerInfo_DeckStorage_TreeItemSchema, { id: 3, name: 'Burn', file: create(ServerInfo_DeckStorage_FileSchema, {}) }),
        create(ServerInfo_DeckStorage_TreeItemSchema, { id: 5, name: 'Tron', file: create(ServerInfo_DeckStorage_FileSchema, {}) }),
      ],
    }),
  });

  it('moves focus to the next deck once the server drops the deleted one, not to the page', async () => {
    const user = userEvent.setup();
    const { store } = renderWithProviders(<Decks />, { preloadedState: connectedState });
    act(() => {
      store.dispatch(server.Actions.backendDecks({ deckList: storage }));
    });
    const [burnMenu] = screen.getAllByRole('button', { name: 'DeckActionsMenu.more' });
    await user.click(burnMenu);
    await user.click(screen.getByRole('menuitem', { name: 'DeckActionsMenu.delete' }));
    await user.click(screen.getByRole('button', { name: 'Common.action.delete' }));
    expect(burnMenu).toHaveFocus();

    act(() => {
      store.dispatch(server.Actions.deckDelete({ deckId: 3 }));
    });
    expect(screen.getAllByRole('button', { name: 'DeckActionsMenu.more' })).toHaveLength(1);
    expect(document.activeElement?.closest('[data-deck-id]')).toHaveAttribute('data-deck-id', '5');
  });
});
