import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { create } from '@bufbuild/protobuf';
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

describe('Decks sharing (Servatrice 3.1)', () => {
  const storage = create(Response_DeckListSchema, {
    root: create(ServerInfo_DeckStorage_FolderSchema, {
      items: [
        create(ServerInfo_DeckStorage_TreeItemSchema, {
          id: 3, name: 'Burn', file: create(ServerInfo_DeckStorage_FileSchema, { creationTime: 1, isPublic: true }),
        }),
        create(ServerInfo_DeckStorage_TreeItemSchema, {
          name: 'Cube',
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

  it('shares a folder\'s decks by path', async () => {
    const { webClient } = renderLoaded();
    folderAction('Cube', 'DeckGridToolbar.shareFolder');
    fireEvent.click(screen.getByRole('button', { name: /DeckSharing.create/ }));
    await waitFor(() => expect(webClient.request.session.deckShareCreate).toHaveBeenCalledWith({
      name: 'DeckSharing.defaultDecksName',
      folderPath: 'Cube',
    }, expect.any(String)));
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
