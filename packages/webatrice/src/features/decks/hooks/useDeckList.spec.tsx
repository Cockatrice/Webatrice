import { act } from '@testing-library/react';
import { create } from '@bufbuild/protobuf';

import { server } from '@cockatrice/datatrice';
import { WebsocketTypes } from '@cockatrice/sockatrice/types';
import {
  Response_DeckListSchema,
  ServerInfo_DeckStorage_FileSchema,
  ServerInfo_DeckStorage_FolderSchema,
  ServerInfo_DeckStorage_TreeItemSchema,
} from '@cockatrice/sockatrice/generated';
import { parseCod } from '@app/services';
import { endSession } from '@app/services/session';
import { hasUnloadRisk } from '../../../services/unloadGuard';

import { connectedState, createMockWebClient, disconnectedState, renderWithProviders } from '../../../__test-utils__';
import { clearDeckEditorCache, getCachedDeck, setCachedDeck } from '../deckEditorCache';
import { deckSaveSignature } from '../deckPersistence';
import { getDeckSaveRegistry } from '../deckSaveRegistry';
import { deckPathSiblings, parentPath, privatePath, publicPath, similarDeckFolders } from '../fixtures/deckPathSiblings';
import { sizedDeckXml } from '../fixtures/deckStorageSize';
import type { HydratedDeck } from '../types';
import { useDeckAutosave, type DeckAutosave } from './useDeckAutosave';
import { clearDecksListCache, useDeckList, type UseDeckList } from './useDeckList';

let latest: UseDeckList;
function Probe({ onDeckCreated, folderPath }: { onDeckCreated: (id: number) => void; folderPath?: string }) {
  latest = useDeckList({ onDeckCreated, folderPath });
  return null;
}

const COD = (format: string) =>
  `<cockatrice_deck version="1"><deckname>D</deckname><format>${format}</format>`
  + '<comments>{"v":1,"updatedAt":"x","priceUsd":3}</comments><zone name="main"/></cockatrice_deck>';

function deckTree() {
  const file = (id: number, name: string, creationTime: number) =>
    create(ServerInfo_DeckStorage_TreeItemSchema, {
      id,
      name,
      file: create(ServerInfo_DeckStorage_FileSchema, { creationTime }),
    });
  return create(Response_DeckListSchema, {
    root: create(ServerInfo_DeckStorage_FolderSchema, { items: [file(1, 'Old', 10), file(2, 'New', 20)] }),
  });
}

function folderTree() {
  const file = (id: number, name: string, creationTime: number, extra: { isPublic?: boolean; colorIdentity?: string } = {}) =>
    create(ServerInfo_DeckStorage_TreeItemSchema, {
      id,
      name,
      file: create(ServerInfo_DeckStorage_FileSchema, { creationTime, ...extra }),
    });
  const folder = (name: string, items: ReturnType<typeof file>[]) =>
    create(ServerInfo_DeckStorage_TreeItemSchema, { name, folder: create(ServerInfo_DeckStorage_FolderSchema, { items }) });
  return create(Response_DeckListSchema, {
    root: create(ServerInfo_DeckStorage_FolderSchema, {
      items: [
        file(1, 'Root deck', 10),
        folder('Modern', [file(3, 'Burn', 30, { isPublic: true, colorIdentity: 'R' }), folder('Old', [file(4, 'Affinity', 20)])]),
      ],
    }),
  });
}

function setup(folderPath?: string, preloadedState = connectedState) {
  const webClient = createMockWebClient();
  const onDeckCreated = vi.fn();
  const view = renderWithProviders(<Probe onDeckCreated={onDeckCreated} folderPath={folderPath} />, {
    preloadedState,
    webClient,
  });
  const listForMove = (deckList = folderTree()) => {
    act(() => view.store.dispatch(server.Actions.backendDecks({ deckList })));
    const requestId = vi.mocked(webClient.request.session.deckDownload).mock.calls.at(-1)?.[1];
    expect(requestId).toEqual(expect.any(String));
    return requestId;
  };
  const downloadForMove = (deckId = 3, deckList = folderTree()) => {
    const requestId = listForMove(deckList);
    act(() => view.store.dispatch(server.Actions.deckDownloaded({ deckId, deck: COD('modern'), requestId })));
    return requestId;
  };
  return { ...view, webClient, onDeckCreated, listForMove, downloadForMove };
}

beforeEach(() => {
  clearDeckEditorCache();
  clearDecksListCache();
});

describe('useDeckList', () => {
  it('retains a details save acknowledged after unmount for the next list visit', () => {
    const webClient = createMockWebClient();
    const preloadedState = { ...connectedState, server: { ...connectedState.server, backendDecks: deckTree() } };
    const first = renderWithProviders(<Probe onDeckCreated={vi.fn()} />, { preloadedState, webClient });
    act(() => first.store.dispatch(server.Actions.deckDownloaded({ deckId: 1, deck: COD('modern') })));
    const onSaved = latest.detailsSaved;
    first.unmount();
    const updated = COD('modern').replace('<comments>', '<bannerCard providerId="id">Island</bannerCard><comments>');
    act(() => onSaved(1, updated));
    renderWithProviders(<Probe onDeckCreated={vi.fn()} />, { preloadedState, webClient });
    expect(latest.documents.get(1)).toBe(updated);
    expect(latest.summaries.get(1)?.bannerCard).toBe('Island');
  });

  it('retains the original document for details editing and refreshes the preview after saving', () => {
    const { store } = setup();
    act(() => store.dispatch(server.Actions.backendDecks({ deckList: deckTree() })));
    const document = COD('modern');
    act(() => store.dispatch(server.Actions.deckDownloaded({ deckId: 1, deck: document })));
    expect(latest.documents.get(1)).toBe(document);
    const updated = document.replace('<comments>', '<bannerCard providerId="id">Island</bannerCard><comments>');
    act(() => latest.detailsSaved(1, updated));
    expect(latest.documents.get(1)).toBe(updated);
    expect(latest.summaries.get(1)?.bannerCard).toBe('Island');
    act(() => latest.refresh());
    expect(latest.documents.size).toBe(0);
  });

  it('clears cached summaries and download requests at session end', () => {
    const webClient = createMockWebClient();
    const preloadedState = {
      ...connectedState,
      server: { ...connectedState.server, backendDecks: deckTree() },
    };
    const first = renderWithProviders(<Probe onDeckCreated={vi.fn()} />, { preloadedState, webClient });
    act(() => {
      first.store.dispatch(server.Actions.deckDownloaded({ deckId: 1, deck: COD('modern') }));
    });
    expect(latest.summaries.get(1)?.format).toBe('modern');
    expect(webClient.request.session.deckDownload).toHaveBeenCalledTimes(2);
    first.unmount();

    const returning = renderWithProviders(<Probe onDeckCreated={vi.fn()} />, { preloadedState, webClient });
    expect(latest.summaries.get(1)?.format).toBe('modern');
    expect(webClient.request.session.deckDownload).toHaveBeenCalledTimes(2);
    returning.unmount();

    endSession();

    renderWithProviders(<Probe onDeckCreated={vi.fn()} />, { preloadedState, webClient });
    expect.soft(latest.summaries.size).toBe(0);
    expect.soft(vi.mocked(webClient.request.session.deckDownload).mock.calls).toEqual([[2], [1], [2], [1]]);
  });

  it('requests the tree when connected without one', () => {
    const { webClient } = setup();
    expect(webClient.request.session.deckList).toHaveBeenCalledTimes(1);
    expect(latest.loading).toBe(true);
  });

  it('flattens the tree newest first, downloads each deck once, and keeps the summaries', () => {
    const { webClient, store } = setup();
    act(() => {
      store.dispatch(server.Actions.backendDecks({ deckList: deckTree() }));
    });
    expect(latest.decks.map((d) => d.name)).toEqual(['New', 'Old']);
    expect(vi.mocked(webClient.request.session.deckDownload).mock.calls).toEqual([[2], [1]]);

    act(() => {
      store.dispatch(server.Actions.deckDownloaded({ deckId: 1, deck: COD('modern') }));
    });
    expect(latest.summaries.get(1)).toEqual(expect.objectContaining({ format: 'modern', usd: 3 }));
    expect(latest.summaries.has(2)).toBe(false);
  });

  it('ignores an unreadable deck download', () => {
    const { store } = setup();
    act(() => {
      store.dispatch(server.Actions.backendDecks({ deckList: deckTree() }));
      store.dispatch(server.Actions.deckDownloaded({ deckId: 1, deck: 'not xml' }));
    });
    expect(latest.summaries.size).toBe(0);
  });

  it('refuses to create or import while disconnected, so the caller keeps its dialog open', () => {
    const { webClient } = setup(undefined, disconnectedState);
    expect(latest.createDeck('Brew', 'modern')).toBe(false);
    expect(latest.importDeck('<cockatrice_deck/>')).toBe(false);
    expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
  });

  it('correlates simultaneous import and first draft save on HTTP without randomUUID', ({ onTestFinished }) => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const onDeckCreated = vi.fn();
    const onStored = vi.fn();
    const deck: HydratedDeck = { name: 'D', format: 'modern', cards: [], meta: { v: 1, updatedAt: 'x' } };
    let draft: DeckAutosave;
    function Both() {
      draft = useDeckAutosave(null, () => deck, null, { key: 'draft', onStored });
      return <Probe onDeckCreated={onDeckCreated} />;
    }
    const { webClient, store } = renderWithProviders(<Both />, { preloadedState: connectedState });
    act(() => {
      latest.importDeck(COD('modern'));
      draft.scheduleSave();
      draft.flushSave();
    });
    const [importId, draftId] = vi.mocked(webClient.request.session.deckUpload).mock.calls.map((call) => call[5]);
    expect(importId).toEqual(expect.any(String));
    expect(draftId).toEqual(expect.any(String));
    expect(importId).not.toBe(draftId);
    const uploaded = (id: number, requestId?: string) => server.Actions.deckUpload({
      path: '', requestId, treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id, name: 'D' }),
    });
    act(() => store.dispatch(uploaded(7, draftId)));
    expect(onStored).toHaveBeenCalledExactlyOnceWith(7, deckSaveSignature(deck));
    expect(onDeckCreated).not.toHaveBeenCalled();
    expect(hasUnloadRisk()).toBe(true);
    act(() => store.dispatch(uploaded(8, importId)));
    expect(onDeckCreated).toHaveBeenCalledExactlyOnceWith(8);
    expect(hasUnloadRisk()).toBe(false);
  });

  it('allows exactly 65,535 UTF-8 bytes and starts no upload or unload guard one byte above', () => {
    const { store, webClient } = setup();
    const full = sizedDeckXml(65_535);
    act(() => {
      expect(latest.importDeck(sizedDeckXml(65_536))).toBe(false);
    });
    expect(latest.storageError).toBe('DeckStorageSize.import');
    expect(hasUnloadRisk()).toBe(false);
    act(() => {
      expect(latest.importDeck(full)).toBe(true);
    });
    expect(webClient.request.session.deckUpload).toHaveBeenCalledExactlyOnceWith('', 0, full, undefined, '', expect.any(String));
    const requestId = vi.mocked(webClient.request.session.deckUpload).mock.calls[0][5];
    act(() => store.dispatch(server.Actions.deckUpload({
      path: '', requestId, treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 42, name: 'Burn' }),
    })));
    expect(hasUnloadRisk()).toBe(false);
  });

  it('keeps guarding an import after its route unmounts until its correlated success', () => {
    const { store, webClient, unmount } = setup();
    act(() => {
      latest.importDeck('<cockatrice_deck version="1"><deckname>Imported</deckname></cockatrice_deck>');
    });
    const requestId = vi.mocked(webClient.request.session.deckUpload).mock.calls[0][5];
    expect(hasUnloadRisk()).toBe(true);
    unmount();

    act(() => {
      store.dispatch(server.Actions.deckUpload({
        path: '', requestId: 'unrelated',
        treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 8, name: 'Imported' }),
      }));
    });
    expect(hasUnloadRisk()).toBe(true);

    act(() => {
      store.dispatch(server.Actions.deckUpload({
        path: '', requestId,
        treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 7, name: 'Imported' }),
      }));
    });
    expect(hasUnloadRisk()).toBe(false);
  });

  it.each(['failure', 'session'] as const)('releases an unmounted import on %s end', (outcome) => {
    const { store, webClient, unmount } = setup();
    act(() => {
      latest.importDeck('<cockatrice_deck version="1"><deckname>Imported</deckname></cockatrice_deck>');
    });
    const requestId = vi.mocked(webClient.request.session.deckUpload).mock.calls[0][5];
    unmount();
    expect(hasUnloadRisk()).toBe(true);

    act(() => store.dispatch(outcome === 'failure'
      ? server.Actions.deckUploadFailed({ path: '', responseCode: 1, requestId })
      : server.Actions.disconnected()));
    expect(hasUnloadRisk()).toBe(false);
  });

  it('creates a deck at the root and reports the id the server assigns', () => {
    const { webClient, store, onDeckCreated } = setup();
    act(() => {
      expect(latest.createDeck('', 'modern')).toBe(true);
    });

    const [path, deckId, xml] = vi.mocked(webClient.request.session.deckUpload).mock.calls[0];
    expect([path, deckId]).toEqual(['', 0]);
    expect(parseCod(xml)).toEqual(expect.objectContaining({ name: 'Decks.list.defaultDeckName', format: 'modern' }));

    act(() => {
      store.dispatch(server.Actions.deckUpload({
        path: '', requestId: vi.mocked(webClient.request.session.deckUpload).mock.calls[0][5],
        treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 7, name: 'Decks.list.defaultDeckName' }),
      }));
    });
    expect(onDeckCreated).toHaveBeenCalledWith(7);
  });

  it('ignores a late same-name creation after leaving and reopening the list', () => {
    const { webClient, store, onDeckCreated, rerender } = setup();
    act(() => latest.createDeck('Brew', 'modern'));
    rerender(<Probe key="reopened" onDeckCreated={onDeckCreated} />);
    act(() => latest.createDeck('Brew', 'modern'));
    const [oldId, currentId] = vi.mocked(webClient.request.session.deckUpload).mock.calls.map((call) => call[5]);
    expect(currentId).toEqual(expect.any(String));
    expect(currentId).not.toBe(oldId);
    const uploaded = (id: number, requestId?: string) => server.Actions.deckUpload({
      path: '', requestId, treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id, name: 'Brew' }),
    });
    act(() => store.dispatch(uploaded(7, oldId)));
    expect(onDeckCreated).not.toHaveBeenCalled();
    act(() => store.dispatch(uploaded(8, currentId)));
    expect(onDeckCreated).toHaveBeenCalledExactlyOnceWith(8);
  });

  it('does not navigate for uploads it did not start', () => {
    const { store, onDeckCreated } = setup();
    act(() => {
      store.dispatch(server.Actions.deckUpload({
        path: '',
        treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 7, name: 'Autosave' }),
      }));
    });
    expect(onDeckCreated).not.toHaveBeenCalled();
  });

  it('deletes a deck and forgets its editor copy', () => {
    const { webClient } = setup();
    setCachedDeck(4, { deck: { name: 'x', meta: { v: 1, updatedAt: 'x' }, cards: [], format: '' }, savedSignature: null });
    act(() => latest.deleteDeck({ id: 4, name: 'x', path: '', creationTime: 0, visibility: 'private' }));
    expect(webClient.request.session.deckDel).toHaveBeenCalledWith(4);
    expect(getCachedDeck(4)).toBeUndefined();
  });

  describe('folders', () => {
    it('does not fall back to uploading at the root when a requested folder is not loaded or is gone', () => {
      const { webClient, store } = setup('Gone');
      expect(latest.folderError).toBe('Decks.folderUnavailable');
      act(() => {
        expect(latest.importDeck(COD('modern'))).toBe(false);
        store.dispatch(server.Actions.backendDecks({ deckList: folderTree() }));
      });
      act(() => {
        expect(latest.createDeck('D', 'modern')).toBe(false);
      });
      expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
      expect(latest.storageError).toBe('Decks.folderUnavailable');
    });

    it('does not write to a private folder the server may confuse with its public sibling', () => {
      const { webClient, store } = setup('wórk');
      act(() => store.dispatch(server.Actions.backendDecks({ deckList: similarDeckFolders() })));
      expect(latest.folderError).toBe('Decks.folderPathAmbiguous');
      act(() => {
        expect(latest.createDeck('D', 'modern')).toBe(false);
        expect(latest.importDeck(COD('modern'))).toBe(false);
        latest.createFolder('Child');
        expect(latest.deleteFolder('wórk')).toBe(false);
      });
      expect(webClient.request.session.deckNewDir).not.toHaveBeenCalled();
      expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
      expect(webClient.request.session.deckDelDir).not.toHaveBeenCalled();
    });

    it('blocks writes to a private folder with a public supplementary-character sibling', () => {
      const { webClient, store } = setup('Deck😃');
      const deckList = create(Response_DeckListSchema, { root: { items: [
        { id: 7, name: 'Deck😀', folder: { isPublic: true } },
        { id: 8, name: 'Deck😃', folder: {} },
      ] } });
      act(() => store.dispatch(server.Actions.backendDecks({ deckList })));
      act(() => {
        latest.importDeck(COD('modern'));
        latest.deleteFolder('Deck😃');
      });
      expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
      expect(webClient.request.session.deckDelDir).not.toHaveBeenCalled();
      expect(latest.storageError).toBe('Decks.folderPathAmbiguous');
    });

    it('rejects paths that would hit a public sibling before tracking uploads or evicting cached edits', () => {
      const { webClient, store, onDeckCreated } = setup(privatePath);
      act(() => store.dispatch(server.Actions.backendDecks({ deckList: deckPathSiblings() })));
      expect(latest.folder.path).toBe(privatePath);
      const deck: HydratedDeck = { name: 'Unsaved', format: '', cards: [], meta: { v: 1, updatedAt: 'x' } };
      setCachedDeck(2, { deck, savedSignature: null });
      act(() => {
        expect(latest.createDeck('D', 'modern')).toBe(false);
        expect(latest.importDeck(COD('modern'))).toBe(false);
        latest.createFolder('Child');
        expect(latest.deleteFolder(privatePath)).toBe(false);
      });
      expect(latest.storageError).toBe('Decks.folderPathTooLong');
      expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
      expect(webClient.request.session.deckNewDir).not.toHaveBeenCalled();
      expect(webClient.request.session.deckDelDir).not.toHaveBeenCalled();
      expect(getCachedDeck(2)?.deck).toBe(deck);
      expect(hasUnloadRisk()).toBe(false);
      act(() => store.dispatch(server.Actions.deckUpload({
        path: privatePath, treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 10, name: 'D' }),
      })));
      expect(onDeckCreated).not.toHaveBeenCalled();
      act(() => latest.deleteDeck(latest.decks.find((item) => item.id === 2)!));
      expect(webClient.request.session.deckDel).toHaveBeenCalledWith(2);
    });

    it('accepts a 255-byte path and validates the full child path before creating a folder', () => {
      const { webClient, store, rerender, onDeckCreated } = setup(parentPath);
      act(() => store.dispatch(server.Actions.backendDecks({ deckList: deckPathSiblings() })));
      const name = '山'.repeat(28);
      act(() => latest.createFolder(`${name}xx`));
      expect(webClient.request.session.deckNewDir).not.toHaveBeenCalled();
      act(() => latest.createFolder('a'.repeat(31)));
      expect(latest.storageError).toBe('CreateFolder.problem.nameTooLong');
      expect(webClient.request.session.deckNewDir).not.toHaveBeenCalled();
      act(() => latest.createFolder(`${name}x`));
      expect(webClient.request.session.deckNewDir).toHaveBeenCalledWith(parentPath, `${name}x`);
      rerender(<Probe folderPath={publicPath} onDeckCreated={onDeckCreated} />);
      expect(latest.createDeck('Test', 'modern')).toBe(false);
      act(() => latest.uploadDestination.confirm(true));
      act(() => {
        expect(latest.createDeck('Test', 'modern')).toBe(true);
        expect(latest.deleteFolder(publicPath)).toBe(true);
      });
      expect(vi.mocked(webClient.request.session.deckUpload).mock.calls[0][0]).toBe(publicPath);
      expect(webClient.request.session.deckDelDir).toHaveBeenCalledWith(publicPath);
    });

    it.each(['refresh', 'failure', 'visibility'])('checks the current tree at send time after %s', (change) => {
      const { webClient, store } = setup('Modern/Old');
      act(() => store.dispatch(server.Actions.backendDecks({ deckList: folderTree() })));
      const reviewed = latest;
      act(() => {
        if (change === 'visibility') {
          store.dispatch(server.Actions.deckVisibilityChanged({ folderPath: 'Modern', isPublic: true }));
        } else {
          latest.refresh();
          if (change === 'failure') {
            store.dispatch(server.Actions.deckListFailed({ responseCode: 3 }));
          }
        }
        expect(reviewed.importDeck(COD('modern'))).toBe(false);
        expect(reviewed.createDeck('New', 'modern')).toBe(false);
        expect(reviewed.createFolder('Child')).toBe(false);
        expect(reviewed.deleteFolder('Modern/Old')).toBe(false);
      });
      expect(webClient.request.session.deckNewDir).not.toHaveBeenCalled();
      expect(webClient.request.session.deckDelDir).not.toHaveBeenCalled();
      expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
      expect(hasUnloadRisk()).toBe(false);
    });

    it('shows a folder with the decks under it, downloading only those', () => {
      const { webClient, store } = setup('Modern');
      act(() => {
        store.dispatch(server.Actions.backendDecks({ deckList: folderTree() }));
      });
      expect(latest.folder.path).toBe('Modern');
      expect(latest.folder.folders.map((f) => [f.name, f.deckCount])).toEqual([['Old', 1]]);
      expect(latest.decks.map((d) => d.name)).toEqual(['Burn', 'Affinity']);
      expect(vi.mocked(webClient.request.session.deckDownload).mock.calls).toEqual([[3], [4]]);
      expect(latest.folderTree).toEqual([expect.objectContaining({
        path: 'Modern', deckCount: 2, children: [expect.objectContaining({ path: 'Modern/Old', deckCount: 1 })],
      })]);
      expect(latest.folderPaths).toEqual(['', 'Modern', 'Modern/Old']);
      expect(latest.decksUnder('Modern').map((d) => d.id)).toEqual([3, 4]);
    });

    it('creates and imports decks into the shown folder', () => {
      const { webClient, store, onDeckCreated } = setup('Modern');
      act(() => {
        store.dispatch(server.Actions.backendDecks({ deckList: folderTree() }));
      });
      act(() => latest.createDeck('Zoo', 'modern'));
      expect(vi.mocked(webClient.request.session.deckUpload).mock.calls[0].slice(0, 2)).toEqual(['Modern', 0]);

      act(() => {
        store.dispatch(server.Actions.deckUpload({
          path: 'Modern', requestId: vi.mocked(webClient.request.session.deckUpload).mock.calls[0][5],
          treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 9, name: 'Zoo' }),
        }));
      });
      expect(onDeckCreated).toHaveBeenCalledWith(9);
    });

    it('creates and deletes folders with deckNewDir / deckDelDir, forgetting the deleted decks', () => {
      const { webClient, store } = setup('Modern');
      act(() => {
        store.dispatch(server.Actions.backendDecks({ deckList: folderTree() }));
      });
      act(() => latest.createFolder('Sideboard plans'));
      expect(webClient.request.session.deckNewDir).toHaveBeenCalledWith('Modern', 'Sideboard plans');

      setCachedDeck(4, { deck: { name: 'x', meta: { v: 1, updatedAt: 'x' }, cards: [], format: '' }, savedSignature: null });
      act(() => latest.deleteFolder('Modern/Old'));
      expect(webClient.request.session.deckDelDir).toHaveBeenCalledWith('Modern/Old');
      expect(getCachedDeck(4)).toBeUndefined();

      act(() => latest.deleteFolder(''));
      expect(webClient.request.session.deckDelDir).toHaveBeenCalledTimes(1);
    });

    it('leaves the source in place when the downloaded deck cannot fit in a new copy', () => {
      const { webClient, store, listForMove } = setup('Modern');
      act(() => store.dispatch(server.Actions.backendDecks({ deckList: folderTree() })));
      const done = vi.fn();
      act(() => latest.moveDeck(latest.decks[0], 'Modern/Old', done));
      const requestId = listForMove();
      act(() => store.dispatch(server.Actions.deckDownloaded({ deckId: 3, deck: sizedDeckXml(65_536), requestId })));
      expect(latest.storageError).toBe('DeckStorageSize.move');
      expect(done).toHaveBeenCalledOnce();
      expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
      act(() => store.dispatch(server.Actions.deckUpload({
        path: 'Modern/Old', requestId, treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 12, name: 'Burn' }),
      })));
      expect(webClient.request.session.deckDel).not.toHaveBeenCalled();
      expect(latest.decks.some((deck) => deck.id === 3)).toBe(true);
    });

    it('moves a deck by uploading a copy into the target, then deleting the original', () => {
      const { webClient, store, onDeckCreated, listForMove } = setup('Modern');
      act(() => {
        store.dispatch(server.Actions.backendDecks({ deckList: folderTree() }));
        store.dispatch(server.Actions.deckDownloaded({ deckId: 3, deck: COD('modern') }));
      });
      vi.mocked(webClient.request.session.deckDownload).mockClear();

      act(() => latest.moveDeck(latest.decks[0], 'Modern/Old'));
      expect(webClient.request.session.deckDownload).not.toHaveBeenCalled();
      const requestId = listForMove();
      expect(webClient.request.session.deckDownload).toHaveBeenCalledWith(3, requestId);
      act(() => store.dispatch(server.Actions.deckDownloaded({ deckId: 3, deck: COD('stale') })));
      expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();

      act(() => {
        store.dispatch(server.Actions.deckDownloaded({ deckId: 3, deck: COD('modern'), requestId }));
      });
      expect(webClient.request.session.deckUpload).toHaveBeenCalledWith('Modern/Old', 0, COD('modern'), true, 'R', requestId);
      act(() => store.dispatch(server.Actions.deckUpload({
        path: 'Modern/Old', requestId: 'other',
        treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 11, name: 'D' }),
      })));
      expect(webClient.request.session.deckDel).not.toHaveBeenCalled();

      act(() => {
        store.dispatch(server.Actions.deckUpload({
          path: 'Modern/Old', requestId,
          treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 12, name: 'D' }),
        }));
      });
      expect(webClient.request.session.deckDel).toHaveBeenCalledWith(3);
      expect(latest.summaries.get(12)).toEqual(expect.objectContaining({ format: 'modern' }));
      expect(onDeckCreated).not.toHaveBeenCalled();
    });

    function startMove() {
      const view = setup('Modern');
      act(() => view.store.dispatch(server.Actions.backendDecks({ deckList: folderTree() })));
      act(() => latest.moveDeck(latest.decks[0], 'Modern/Old'));
      const requestId = view.downloadForMove();
      expect(view.webClient.request.session.deckUpload).toHaveBeenCalledOnce();
      return { ...view, requestId };
    }

    it('blocks cached edits even if the save registry has no entry', () => {
      const { webClient, store } = setup('Modern');
      act(() => store.dispatch(server.Actions.backendDecks({ deckList: folderTree() })));
      const deck: HydratedDeck = { name: 'Changed', format: '', cards: [], meta: { v: 1, updatedAt: 'x' } };
      setCachedDeck(3, { deck, savedSignature: deckSaveSignature({ ...deck, name: 'Burn' }) });
      vi.clearAllMocks();
      act(() => latest.moveDeck(latest.decks[0], 'Modern/Old'));
      expect(latest.storageError).toBe('MoveDeck.unsaved');
      expect(webClient.request.session.deckList).not.toHaveBeenCalled();
      expect(getCachedDeck(3)?.deck).toBe(deck);
    });

    it.each(['listing', 'downloading'] as const)('rechecks for dirty edits while %s', (stage) => {
      const { webClient, store, listForMove } = setup('Modern');
      act(() => store.dispatch(server.Actions.backendDecks({ deckList: folderTree() })));
      const registry = getDeckSaveRegistry(store, webClient);
      registry.initialize(3, 'saved');
      act(() => latest.moveDeck(latest.decks[0], 'Modern/Old'));
      const requestId = stage === 'downloading' ? listForMove() : undefined;
      registry.markDirty(3);
      act(() => store.dispatch(stage === 'listing'
        ? server.Actions.backendDecks({ deckList: folderTree() })
        : server.Actions.deckDownloaded({ deckId: 3, deck: COD('modern'), requestId })));
      expect(latest.storageError).toBe('MoveDeck.unsaved');
      expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
      expect(webClient.request.session.deckDel).not.toHaveBeenCalled();
      registry.dispose();
    });

    it.each(['saving', 'failed', 'saved'] as const)('keeps the source when a concurrent edit is %s by upload completion', (status) => {
      const { webClient, store, requestId } = startMove();
      const registry = getDeckSaveRegistry(store, webClient);
      const deck: HydratedDeck = { name: 'Changed', format: '', cards: [], meta: { v: 1, updatedAt: 'x' } };
      const savedSignature = deckSaveSignature({ ...deck, name: 'Burn' });
      registry.initialize(3, savedSignature);
      setCachedDeck(3, { deck, savedSignature });
      registry.save(3, deck);
      if (status !== 'saving') {
        vi.mocked(webClient.request.session.deckUpdate).mock.calls[0][4]!(status === 'failed' ? { responseCode: 1 } : null);
      }
      act(() => store.dispatch(server.Actions.deckUpload({
        path: 'Modern/Old', requestId, treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 12, name: 'D' }),
      })));
      expect(latest.storageError).toBe('MoveDeck.keptOriginal');
      expect(webClient.request.session.deckDel).not.toHaveBeenCalled();
      expect(getCachedDeck(3)?.deck).toBe(deck);
      registry.dispose();
    });

    function inheritedTree(targetPublic = false) {
      return create(Response_DeckListSchema, { root: { items: [
        { id: 8, name: 'Shared', folder: { isPublic: true, items: [{ id: 3, name: 'Burn', file: { colorIdentity: 'R' } }] } },
        { id: 9, name: 'Modern', folder: { isPublic: targetPublic, items: [{ id: 10, name: 'Old', folder: {} }] } },
      ] } });
    }

    it.each(['click', 'listing', 'download', 'upload'])('stops an inherited move if a public ancestor appears at %s', (stage) => {
      const { webClient, store, listForMove } = setup('Shared');
      act(() => store.dispatch(server.Actions.backendDecks({ deckList: inheritedTree() })));
      const reviewed = latest;
      expect(reviewed.decks[0].visibility).toBe('inherited');
      expect(reviewed.moveTarget('Modern/Old')).toBe('private');
      const done = vi.fn();
      const publish = () => store.dispatch(server.Actions.deckVisibilityChanged({ folderPath: 'Modern', isPublic: true }));
      act(() => {
        if (stage === 'click') {
          publish();
        }
        reviewed.moveDeck(reviewed.decks[0], 'Modern/Old', done);
      });
      if (stage === 'listing') {
        act(() => store.dispatch(server.Actions.backendDecks({ deckList: inheritedTree(true) })));
      } else if (stage === 'download' || stage === 'upload') {
        const requestId = listForMove(inheritedTree());
        act(() => {
          if (stage === 'download') {
            publish();
          }
          store.dispatch(server.Actions.deckDownloaded({ deckId: 3, deck: COD('modern'), requestId }));
          if (stage === 'upload') {
            publish();
            store.dispatch(server.Actions.deckUpload({
              path: 'Modern/Old', requestId, treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 12, name: 'Burn' }),
            }));
          }
        });
      }
      expect(done).toHaveBeenCalledOnce();
      expect(latest.storageError).toBe(stage === 'upload' ? 'MoveDeck.keptOriginal' : 'MoveDeck.visibilityChanged');
      expect(webClient.request.session.deckUpload).toHaveBeenCalledTimes(stage === 'upload' ? 1 : 0);
      expect(webClient.request.session.deckDel).not.toHaveBeenCalled();
    });

    it.each(['pending', 'failed'])('refuses an upload while another list refresh is %s', (status) => {
      const { webClient, store, listForMove } = setup('Shared');
      act(() => store.dispatch(server.Actions.backendDecks({ deckList: inheritedTree() })));
      act(() => latest.moveDeck(latest.decks[0], 'Modern/Old'));
      const requestId = listForMove(inheritedTree());
      act(() => {
        latest.refresh();
        if (status === 'failed') {
          store.dispatch(server.Actions.deckListFailed({ responseCode: 3 }));
        }
        store.dispatch(server.Actions.deckDownloaded({ deckId: 3, deck: COD('modern'), requestId }));
      });
      expect(latest.storageError).toBe('Decks.moveFailed');
      expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
      expect(webClient.request.session.deckDel).not.toHaveBeenCalled();
    });

    it.each([false, true])('moves an inherited deck when the reviewed public flag stays %s', (isPublic) => {
      const { webClient, store, downloadForMove } = setup('Shared');
      act(() => store.dispatch(server.Actions.backendDecks({ deckList: inheritedTree(isPublic) })));
      act(() => latest.moveDeck(latest.decks[0], 'Modern/Old'));
      const requestId = downloadForMove(3, inheritedTree(isPublic));
      expect(webClient.request.session.deckUpload).toHaveBeenCalledExactlyOnceWith(
        'Modern/Old', 0, COD('modern'), false, 'R', requestId,
      );
      act(() => store.dispatch(server.Actions.deckUpload({
        path: 'Modern/Old', requestId, treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 12, name: 'Burn' }),
      })));
      expect(webClient.request.session.deckDel).toHaveBeenCalledExactlyOnceWith(3);
    });

    it('refuses a previously private destination with a new public ancestor during download', () => {
      const { webClient, store, listForMove } = setup();
      act(() => store.dispatch(server.Actions.backendDecks({ deckList: folderTree() })));
      act(() => latest.moveDeck(latest.decks.find((deck) => deck.id === 1)!, 'Modern/Old'));
      const requestId = listForMove();
      act(() => {
        store.dispatch(server.Actions.deckVisibilityChanged({ folderPath: 'Modern', isPublic: true }));
        store.dispatch(server.Actions.deckDownloaded({ deckId: 1, deck: COD('modern'), requestId }));
      });
      expect(latest.storageError).toBe('MoveDeck.privateOnly');
      expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
      expect(webClient.request.session.deckDel).not.toHaveBeenCalled();
    });

    it('keeps the source when the destination disappeared before the upload acknowledgement', () => {
      const { webClient, store, requestId } = startMove();
      act(() => {
        store.dispatch(server.Actions.deckDelDir({ path: 'Modern/Old' }));
        store.dispatch(server.Actions.deckUpload({
          path: 'Modern/Old', requestId, treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 12, name: 'D' }),
        }));
      });
      expect(latest.storageError).toBe('MoveDeck.keptOriginal');
      expect(webClient.request.session.deckDel).not.toHaveBeenCalled();
    });

    it('releases a timed-out move and allows another attempt', () => {
      const { store, listForMove } = setup('Modern');
      act(() => store.dispatch(server.Actions.backendDecks({ deckList: folderTree() })));
      const done = vi.fn();
      act(() => latest.moveDeck(latest.decks[0], 'Modern/Old', done));
      act(() => store.dispatch(server.Actions.deckListFailed({ responseCode: 1, failure: WebsocketTypes.CommandFailure.Timeout })));
      expect(done).toHaveBeenCalledOnce();
      expect(latest.storageError).toBe('CommandFailure.timeout');
      act(() => latest.moveDeck(latest.decks[0], 'Modern/Old', done));
      listForMove();
      act(() => store.dispatch(server.Actions.disconnected()));
      expect(done).toHaveBeenCalledTimes(2);
    });

    it('keeps the original when the copy fails, and never pairs a later answer with the failed move', () => {
      const { webClient, store, onDeckCreated, requestId } = startMove();

      act(() => {
        store.dispatch(server.Actions.deckUploadFailed({ path: 'Modern/Old', responseCode: 17, requestId }));
      });
      expect(latest.storageError).toBe('Decks.moveFailed');

      act(() => {
        store.dispatch(server.Actions.deckUpload({
          path: 'Modern/Old', requestId,
          treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 13, name: 'D' }),
        }));
      });
      expect(webClient.request.session.deckDel).not.toHaveBeenCalled();
      expect(onDeckCreated).not.toHaveBeenCalled();

      act(() => latest.dismissStorageError());
      expect(latest.storageError).toBeNull();
    });

    it('ignores an unmatched answer while a move waits, and matches a nameless import by the server\'s name', () => {
      const { webClient, store, onDeckCreated } = startMove();
      act(() => {
        latest.importDeck('<cockatrice_deck version="1"><zone name="main"/></cockatrice_deck>');
      });
      const importRequestId = vi.mocked(webClient.request.session.deckUpload).mock.calls.at(-1)?.[5];

      act(() => {
        store.dispatch(server.Actions.deckUpload({
          path: 'Modern',
          requestId: importRequestId,
          treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 20, name: 'Unnamed deck' }),
        }));
      });
      expect(onDeckCreated).toHaveBeenCalledWith(20);
      expect(webClient.request.session.deckDel).not.toHaveBeenCalled();

      act(() => {
        store.dispatch(server.Actions.deckUpload({
          path: 'Elsewhere',
          treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 21, name: 'D' }),
        }));
      });
      expect(webClient.request.session.deckDel).not.toHaveBeenCalled();
    });

    it('drops a move whose download fails, so a later download does not run it', () => {
      const { webClient, store, listForMove } = setup('Modern');
      act(() => {
        store.dispatch(server.Actions.backendDecks({ deckList: folderTree() }));
      });
      act(() => latest.moveDeck(latest.decks[0], 'Modern/Old'));
      const requestId = listForMove();
      act(() => {
        store.dispatch(server.Actions.deckDownloadFailed({ deckId: 3, responseCode: 17, requestId }));
      });
      expect(latest.storageError).toBe('Decks.moveFailed');

      act(() => {
        store.dispatch(server.Actions.deckDownloaded({ deckId: 3, deck: COD('modern'), requestId }));
      });
      expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
    });

    it('does not move a deck into its own folder', () => {
      const { webClient, store } = setup('Modern');
      act(() => {
        store.dispatch(server.Actions.backendDecks({ deckList: folderTree() }));
      });
      vi.mocked(webClient.request.session.deckDownload).mockClear();
      act(() => latest.moveDeck(latest.decks[0], 'Modern'));
      expect(webClient.request.session.deckDownload).not.toHaveBeenCalled();
    });
  });

  it('refresh drops summaries and clean editor copies, keeps unsaved ones, and re-requests everything', () => {
    const { webClient, store } = setup();
    act(() => {
      store.dispatch(server.Actions.backendDecks({ deckList: deckTree() }));
      store.dispatch(server.Actions.deckDownloaded({ deckId: 1, deck: COD('modern') }));
    });
    const cached: HydratedDeck = { name: 'x', meta: { v: 1, updatedAt: 'x' }, cards: [], format: '' };
    setCachedDeck(1, { deck: cached, savedSignature: deckSaveSignature(cached) });
    setCachedDeck(2, { deck: cached, savedSignature: deckSaveSignature(cached) });
    setCachedDeck(3, { deck: { ...cached, name: 'unsaved' }, savedSignature: deckSaveSignature(cached) });
    const registry = getDeckSaveRegistry(store, webClient);
    registry.connect();
    registry.initialize(2, deckSaveSignature(cached));
    registry.markDirty(2);

    act(() => latest.refresh());

    expect(latest.summaries.size).toBe(0);
    expect(getCachedDeck(1)).toBeUndefined();
    expect(getCachedDeck(2)).toBeDefined();
    expect(getCachedDeck(3)).toBeDefined();
    expect(webClient.request.session.deckList).toHaveBeenCalledTimes(2);
  });
});

describe('sparse storage acknowledgements', () => {
  it('preserves color identity through edit then move', () => {
    const { store, webClient, downloadForMove } = setup('Modern');
    act(() => store.dispatch(server.Actions.backendDecks({ deckList: folderTree() })));
    act(() => store.dispatch(server.Actions.deckUpdated({ deckId: 3, treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, {
      id: 3, name: 'Burn', file: { creationTime: 50, isPublic: true },
    }) })));
    act(() => latest.moveDeck(latest.decks[0], ''));
    const requestId = downloadForMove(3, server.Selectors.getBackendDecks(store.getState())!);
    expect(webClient.request.session.deckUpload).toHaveBeenLastCalledWith('', 0, COD('modern'), true, 'R', requestId);
  });

  it('refetches unknown metadata before moving a newly moved deck again', () => {
    const { store, webClient, downloadForMove } = setup('Modern');
    act(() => store.dispatch(server.Actions.backendDecks({ deckList: folderTree() })));
    act(() => latest.moveDeck(latest.decks[0], ''));
    const requestId = downloadForMove();
    act(() => store.dispatch(server.Actions.deckUpload({ path: '', requestId, treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, {
      id: 8, name: 'D', file: { creationTime: 60, isPublic: true },
    }) })));
    vi.clearAllMocks();
    act(() => latest.moveDeck(latest.decksUnder('').find((d) => d.id === 8)!, 'Modern/Old'));
    expect(webClient.request.session.deckList).toHaveBeenCalledOnce();
    expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
    const listed = folderTree();
    listed.root!.items.push(create(ServerInfo_DeckStorage_TreeItemSchema, {
      id: 8, name: 'D', file: { creationTime: 60, isPublic: true, colorIdentity: 'R' },
    }));
    const nextId = downloadForMove(8, listed);
    expect(webClient.request.session.deckUpload).toHaveBeenLastCalledWith('Modern/Old', 0, COD('modern'), true, 'R', nextId);
  });
});
