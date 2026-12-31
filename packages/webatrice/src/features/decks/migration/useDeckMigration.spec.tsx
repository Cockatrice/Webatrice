import { act, waitFor } from '@testing-library/react';
import { create } from '@bufbuild/protobuf';

import { server } from '@cockatrice/datatrice';
import {
  Response_DeckListSchema, ServerInfo_DeckStorage_TreeItemSchema, ServerInfo_User_UserLevelFlag,
} from '@cockatrice/sockatrice/generated';
import { importCustomSetFiles, importReplayFiles, lookupCards, parseCod, type LookupResult } from '@app/services';
import { useBackendDeckList } from '@app/hooks';
import { hasUnloadRisk } from '../../../services/unloadGuard';

import { connectedState, createMockWebClient, makeUser, renderWithProviders } from '../../../__test-utils__';
import { sizedDeckXml } from '../fixtures/deckStorageSize';
import type { SourceFile } from './fileSources';
import { useDeckMigration, type DeckMigration } from './useDeckMigration';

vi.mock('@app/services', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/services')>()),
  lookupCards: vi.fn(),
  lookupLocalCards: vi.fn(async () => new Map()),
  importReplayFiles: vi.fn(),
  importCustomSetFiles: vi.fn(),
}));

vi.mock('./pacedQueue', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./pacedQueue')>()),
  SERVER_PACING: { intervalMs: 0, floodBackoffMs: 0, maxFloodRetries: 2 },
}));

const registered = {
  ...connectedState,
  server: {
    ...(connectedState.server as object),
    user: makeUser({ userLevel: ServerInfo_User_UserLevelFlag.IsRegistered }),
    backendDecks: create(Response_DeckListSchema, { root: {} }),
  },
} as typeof connectedState;

let migration: DeckMigration;
let refresh: () => void;
function DeckList() {
  refresh = useBackendDeckList().refresh;
  return null;
}

function Probe() {
  migration = useDeckMigration();
  return null;
}

function source(path: string, text: string): SourceFile {
  return { file: new File([text], path.split('/').pop()!), path };
}

const SOURCES = [
  source('Cockatrice/decks/Burn/burn.txt', '4 Lightning Bolt\n\n2 Negate'),
  source('Cockatrice/replays/replay_1.cor', 'x'),
];

beforeEach(() => {
  vi.mocked(lookupCards).mockResolvedValue(new Map([
    ['Lightning Bolt', { found: true, source: 'scryfall', name: 'Lightning Bolt', colors: ['R'], printings: [] }],
  ]));
  vi.mocked(importReplayFiles).mockResolvedValue({ imported: [{ name: 'replay_1.cor' }], skipped: [], failed: [] });
});

async function previewed(state = registered, files = SOURCES) {
  const webClient = createMockWebClient();
  const { store } = renderWithProviders(<><DeckList /><Probe /></>, { preloadedState: state, webClient });
  await act(() => migration.addSources(files));
  if (state.server?.backendDecks) {
    const deckList = state.server.backendDecks;
    act(() => store.dispatch(server.Actions.backendDecks({ deckList })));
  }
  expect(migration.stage).toBe('preview');
  return { webClient, store };
}

it('scans dropped files into a preview with folders, unknown cards and replays', async () => {
  await previewed();
  expect(migration.previews).toEqual([expect.objectContaining({
    name: 'burn', folder: ['Burn'], cardCount: 6, unknownCount: 2, uncheckedCount: 0, uncheckedPrintingCount: 0, onServer: false,
  })]);
  expect(migration.sources?.replays).toHaveLength(1);
  expect(migration.plan.folders).toEqual([
    { parent: '', name: 'Imported from desktop' },
    { parent: 'Imported from desktop', name: 'Burn' },
  ]);
});

it('reports an oversized outgoing deck and continues with the next file in the same batch', async () => {
  const { webClient, store } = await previewed(registered, [
    source('large.cod', sizedDeckXml(65_535)), source('small.txt', '4 Lightning Bolt'),
  ]);
  act(() => migration.setDestination(''));
  expect(migration.plan.uploads).toHaveLength(2);
  let started!: Promise<void>;
  act(() => {
    started = migration.start();
  });
  await waitFor(() => expect(webClient.request.session.deckUpload).toHaveBeenCalledOnce());
  const [path, , xml, , , requestId] = vi.mocked(webClient.request.session.deckUpload).mock.calls[0];
  expect(parseCod(xml).name).toBe('small');
  act(() => store.dispatch(server.Actions.deckUpload({
    path, requestId, treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 42, name: 'small', file: {} }),
  })));
  await act(() => started);
  expect(migration.result?.decks).toMatchObject({
    imported: [{ deckId: 42, name: 'small' }],
    failed: [{ name: 'Burn', reason: 'storageLimit' }],
    notStarted: 0,
  });
});

it('keeps local imports available but never sends deck writes without a loaded list', async () => {
  const pending = { ...registered, server: { ...registered.server, backendDecks: null } } as typeof registered;
  const { webClient, store } = await previewed(pending);
  expect(migration.canStoreDecks).toBe(false);
  act(() => store.dispatch(server.Actions.deckListFailed({ responseCode: 3 })));
  expect(migration.storageNotice).toBe('DeckMigration.listFailed');
  await act(() => migration.start());
  expect(migration.result?.replays?.imported).toHaveLength(1);
  expect(migration.result?.decks).toBeNull();
  expect(webClient.request.session.deckNewDir).not.toHaveBeenCalled();
  expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
});

it.each(['pending', 'failed'])('imports only local files when a cached listing refresh is %s', async (status) => {
  const { webClient, store } = await previewed(registered, [...SOURCES, source('Cockatrice/customsets/local.xml', 'x')]);
  vi.mocked(importCustomSetFiles).mockResolvedValueOnce({
    imported: [{ name: 'local.xml' }], skipped: [], failed: [], unknownSets: [], counts: null,
  });
  expect(migration.canStoreDecks).toBe(true);
  act(() => refresh());
  if (status === 'failed') {
    act(() => store.dispatch(server.Actions.deckListFailed({ responseCode: 3 })));
  }
  // An unrelated write can replace the stored tree, but cannot validate the listing.
  act(() => store.dispatch(server.Actions.deckNewDir({ path: '', dirName: 'Other' })));
  expect(server.Selectors.getBackendDecks(store.getState())?.root).toBeDefined();
  expect(migration.canStoreDecks).toBe(false);
  expect(migration.plan.uploads).toHaveLength(0);
  await act(() => migration.start());
  expect(migration.result?.replays?.imported).toHaveLength(1);
  expect(migration.result?.customSets?.imported).toHaveLength(1);
  expect(migration.result?.decks).toBeNull();
  expect(webClient.request.session.deckNewDir).not.toHaveBeenCalled();
  expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
});

it.each(['pending', 'failed', 'replaced'])('stops before upload when a refresh is %s during folder creation', async (status) => {
  const { webClient, store } = await previewed();
  act(() => migration.setDestination(''));
  let started!: Promise<void>;
  act(() => {
    started = migration.start();
  });
  await waitFor(() => expect(webClient.request.session.deckNewDir).toHaveBeenCalledOnce());
  const requestId = vi.mocked(webClient.request.session.deckNewDir).mock.calls[0][2];
  act(() => {
    refresh();
    if (status === 'failed') {
      store.dispatch(server.Actions.deckListFailed({ responseCode: 3 }));
    } else if (status === 'replaced') {
      store.dispatch(server.Actions.backendDecks({ deckList: create(Response_DeckListSchema, { root: {} }) }));
    }
    store.dispatch(server.Actions.deckNewDir({ path: '', dirName: 'Burn', requestId }));
  });
  await act(() => started);
  expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
  expect(migration.result?.decks?.notStarted).toBe(1);
  expect(migration.result?.legErrors).toEqual([{ leg: 'decks', destinationChanged: true }]);
});

it('requires opt-in before creating a new descendant in a public folder and honours the confirmed import', async () => {
  const { webClient, store } = await previewed();
  act(() => store.dispatch(server.Actions.backendDecks({ deckList: create(Response_DeckListSchema, {
    root: { items: [{ name: 'Imported from desktop', folder: { isPublic: true } }] },
  }) })));
  expect(migration.publicPaths).toEqual(['Imported from desktop/Burn']);
  await act(() => migration.start());
  expect(migration.stage).toBe('preview');
  expect(webClient.request.session.deckNewDir).not.toHaveBeenCalled();
  act(() => migration.confirmPublic(true));
  let started!: Promise<void>;
  act(() => {
    started = migration.start();
  });
  await waitFor(() => expect(webClient.request.session.deckNewDir).toHaveBeenCalledOnce());
  const [path, dirName, requestId] = vi.mocked(webClient.request.session.deckNewDir).mock.calls[0];
  act(() => store.dispatch(server.Actions.deckNewDir({ path, dirName, requestId })));
  await waitFor(() => expect(webClient.request.session.deckUpload).toHaveBeenCalledOnce());
  const upload = vi.mocked(webClient.request.session.deckUpload).mock.calls[0];
  expect(upload[0]).toBe('Imported from desktop/Burn');
  expect(upload[3]).toBeUndefined();
  act(() => store.dispatch(server.Actions.deckUpload({
    path: upload[0], requestId: upload[5], treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 42, name: 'burn', file: {} }),
  })));
  await act(() => started);
  expect(migration.result?.decks?.imported[0].deckId).toBe(42);
});

it('rechecks the folder before writing if a public lookalike appeared during a local import', async () => {
  const { webClient, store } = await previewed();
  act(() => migration.setDestination('wórk'));
  expect(migration.plan.folders[0]).toEqual({ parent: '', name: 'wórk' });
  vi.mocked(importReplayFiles).mockImplementationOnce(async () => {
    store.dispatch(server.Actions.backendDecks({ deckList: create(Response_DeckListSchema, {
      root: { items: [{ name: 'Work', folder: { isPublic: true } }] },
    }) }));
    return { imported: [{ name: 'replay_1.cor' }], skipped: [], failed: [] };
  });
  await act(() => migration.start());
  expect(migration.result?.replays?.imported).toHaveLength(1);
  expect(migration.result?.decks?.notStarted).toBe(1);
  expect(migration.result?.legErrors).toEqual([{ leg: 'decks', destinationChanged: true }]);
  expect(webClient.request.session.deckNewDir).not.toHaveBeenCalled();
  expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
});

it('does not retry a paced upload into a folder that has since become public', async () => {
  const { webClient, store } = await previewed();
  act(() => {
    migration.setDestination('');
    store.dispatch(server.Actions.backendDecks({ deckList: create(Response_DeckListSchema, {
      root: { items: [{ name: 'Burn', folder: {} }] },
    }) }));
  });
  let started!: Promise<void>;
  act(() => {
    started = migration.start();
  });
  await waitFor(() => expect(webClient.request.session.deckUpload).toHaveBeenCalledOnce());
  const requestId = vi.mocked(webClient.request.session.deckUpload).mock.calls[0][5];
  act(() => {
    store.dispatch(server.Actions.deckVisibilityChanged({ folderPath: 'Burn', isPublic: true }));
    store.dispatch(server.Actions.deckUploadFailed({ path: 'Burn', responseCode: 18, requestId }));
  });
  await act(() => started);
  expect(webClient.request.session.deckUpload).toHaveBeenCalledOnce();
  expect(migration.result?.legErrors).toEqual([{ leg: 'decks', destinationChanged: true }]);
});

it('creates folders, uploads with pacing, retries a flood and summarises every leg', async () => {
  const { webClient, store } = await previewed();
  act(() => migration.setDestination(''));
  let started!: Promise<void>;
  act(() => {
    started = migration.start();
  });
  expect(hasUnloadRisk()).toBe(true);

  await waitFor(() => expect(webClient.request.session.deckNewDir).toHaveBeenCalledTimes(1));
  const dir = vi.mocked(webClient.request.session.deckNewDir).mock.calls[0];
  expect(dir.slice(0, 2)).toEqual(['', 'Burn']);
  act(() => {
    store.dispatch(server.Actions.deckNewDirFailed({ path: '', dirName: 'Burn', responseCode: 18, requestId: dir[2] }));
  });
  await waitFor(() => expect(webClient.request.session.deckNewDir).toHaveBeenCalledTimes(2));
  act(() => {
    store.dispatch(server.Actions.deckNewDir({
      path: '', dirName: 'Burn', requestId: vi.mocked(webClient.request.session.deckNewDir).mock.calls[1][2],
    }));
  });

  await waitFor(() => expect(webClient.request.session.deckUpload).toHaveBeenCalledTimes(1));
  const first = vi.mocked(webClient.request.session.deckUpload).mock.calls[0];
  expect(first[0]).toBe('Burn');
  expect(first[4]).toBe('R');
  expect(parseCod(first[2]).cards.map((c) => [c.name, c.category])).toEqual([['Lightning Bolt', 'main'], ['Negate', 'sideboard']]);
  act(() => {
    store.dispatch(server.Actions.deckUploadFailed({ path: 'Burn', responseCode: 18, requestId: first[5] }));
  });

  await waitFor(() => expect(webClient.request.session.deckUpload).toHaveBeenCalledTimes(2));
  const retry = vi.mocked(webClient.request.session.deckUpload).mock.calls[1];
  act(() => {
    store.dispatch(server.Actions.deckUpload({
      path: 'Burn', requestId: retry[5], treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 41, name: 'burn' }),
    }));
  });
  await act(() => started);

  expect(migration.stage).toBe('done');
  expect(hasUnloadRisk()).toBe(false);
  expect(migration.result?.decks).toEqual({
    imported: [expect.objectContaining({ deckId: 41, name: 'burn', path: 'Burn', unknownCount: 2 })],
    skipped: [],
    failed: [],
    notStarted: 0,
  });
  expect(migration.result?.stoppedLegs).toEqual([]);
  expect(migration.result?.replays?.imported).toHaveLength(1);
  expect(vi.mocked(importReplayFiles).mock.calls[0][1]?.relativePathOf?.(SOURCES[1].file)).toBe('Cockatrice/replays/replay_1.cor');
});

it('ignores replies from an earlier migration after reopening the dialog', async () => {
  const { webClient, store, rerender } = renderWithProviders(<Probe key="first" />, { preloadedState: registered });
  let previous: string | undefined;
  for (const attempt of [0, 1]) {
    if (attempt) {
      rerender(<Probe key="second" />);
    }
    await act(() => migration.addSources([source(`burn-${attempt}.txt`, '4 Lightning Bolt')]));
    act(() => store.dispatch(server.Actions.backendDecks({ deckList: create(Response_DeckListSchema, { root: {} }) })));
    act(() => migration.setDestination(''));
    let started!: Promise<void>;
    act(() => {
      started = migration.start();
    });
    await waitFor(() => expect(webClient.request.session.deckUpload).toHaveBeenCalledTimes(attempt + 1));
    const requestId = vi.mocked(webClient.request.session.deckUpload).mock.calls[attempt][5];
    if (previous) {
      act(() => store.dispatch(server.Actions.deckUploadFailed({ path: '', requestId: previous, responseCode: 3 })));
    }
    act(() => store.dispatch(server.Actions.deckUpload({
      path: '', requestId, treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 40 + attempt, name: `burn-${attempt}`, file: {} }),
    })));
    await act(() => started);
    expect(migration.result?.decks?.imported[0]?.deckId).toBe(40 + attempt);
    previous = requestId;
  }
});

it('reports the decks under a folder the server refused instead of uploading them', async () => {
  const { webClient, store } = await previewed();
  act(() => migration.setDestination(''));
  let started!: Promise<void>;
  act(() => {
    started = migration.start();
  });
  await waitFor(() => expect(webClient.request.session.deckNewDir).toHaveBeenCalledTimes(1));
  act(() => {
    store.dispatch(server.Actions.deckNewDirFailed({
      path: '', dirName: 'Burn', responseCode: 3, requestId: vi.mocked(webClient.request.session.deckNewDir).mock.calls[0][2],
    }));
  });
  await act(() => started);

  expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
  expect(migration.result?.decks?.failed).toEqual([{ name: 'burn', reason: 'folder', folder: 'Burn', code: 3 }]);
  expect(migration.stage).toBe('done');
});

it('stops between legs when cancelled during the replay import, and reports what was left', async () => {
  const { webClient } = await previewed();
  vi.mocked(importReplayFiles).mockImplementation(async (_files, options) => {
    migration.cancel();
    expect(options?.isCancelled?.()).toBe(true);
    return { imported: [], skipped: [], failed: [] };
  });
  await act(() => migration.start());

  expect(webClient.request.session.deckNewDir).not.toHaveBeenCalled();
  expect(migration.stage).toBe('done');
  expect(migration.result?.stoppedLegs).toEqual(['replays']);
  expect(migration.result?.decks).toMatchObject({ imported: [], notStarted: 1, stopped: 'cancelled' });
});

it('reaches the summary with the error when a local leg fails', async () => {
  await previewed(connectedState);
  const failure = new Error('disk full');
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(importReplayFiles).mockRejectedValue(failure);
  await act(() => migration.start());

  expect(migration.stage).toBe('done');
  expect(migration.result?.replays).toBeNull();
  expect(migration.result?.legErrors).toEqual([{ leg: 'replays' }]);
  expect(log).toHaveBeenCalledWith('Failed to import replays', failure);
  log.mockRestore();
});

it('imports replays only, and no decks, for an unregistered user', async () => {
  const { webClient } = await previewed(connectedState);
  expect(migration.canStoreDecks).toBe(false);
  await act(() => migration.start());
  expect(webClient.request.session.deckUpload).not.toHaveBeenCalled();
  expect(migration.result?.decks).toBeNull();
  expect(migration.result?.replays?.imported).toHaveLength(1);
});

it('says when nothing importable was found', async () => {
  renderWithProviders(<Probe />, { preloadedState: registered, webClient: createMockWebClient() });
  await act(() => migration.addSources([source('Cockatrice/settings/servers.ini', 'x')]));
  expect(migration.stage).toBe('source');
  expect(migration.error).toBe('DeckMigration.error.nothingFound');
});

it('tells unchecked cards from unknown ones, and a retry keeps the cards it already found', async () => {
  vi.mocked(lookupCards).mockResolvedValueOnce(new Map([
    ['Lightning Bolt', { found: true, source: 'scryfall', name: 'Lightning Bolt', colors: ['R'], printings: [] }],
    ['Negate', { found: false, source: 'unknown', name: 'Negate', printings: [], failure: 'rateLimited' }],
  ]));
  await previewed();
  expect(migration.previews[0]).toMatchObject({ unknownCount: 0, uncheckedCount: 2 });
  expect(migration.lookupFailure).toBe('rateLimited');

  vi.mocked(lookupCards).mockResolvedValueOnce(new Map([
    ['Negate', { found: true, source: 'scryfall', name: 'Negate', colors: ['U'], printings: [] }],
  ]));
  await act(() => migration.recheckCards());
  expect(vi.mocked(lookupCards).mock.lastCall?.[0]).toEqual([{ name: 'Negate' }]);
  expect(migration.previews[0]).toMatchObject({ unknownCount: 0, uncheckedCount: 0 });
  expect(migration.lookupFailure).toBeNull();
});

it('says that no card was checked when the lookup itself breaks', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(lookupCards).mockRejectedValueOnce(new Error('database closed'));
  await previewed();
  expect(migration.previews[0]).toMatchObject({ unknownCount: 0, uncheckedCount: 6 });
  expect(migration.lookupFailure).toBe('failed');
  await act(() => migration.recheckCards());
  expect(migration.previews[0]).toMatchObject({ unknownCount: 2, uncheckedCount: 0 });
  log.mockRestore();
});

it('retries only the cards of decks it would upload', async () => {
  const failed = (name: string): [string, LookupResult] =>
    [name, { found: false, source: 'unknown', name, printings: [], failure: 'failed' }];
  vi.mocked(lookupCards).mockResolvedValueOnce(new Map([failed('Lightning Bolt'), failed('Negate'), failed('Opt')]));
  const { store } = await previewed(registered, [
    source('burn.txt', '4 Lightning Bolt'), source('counter.txt', '2 Negate'), source('taken.txt', '1 Opt'),
  ]);
  act(() => {
    migration.setDestination('');
    store.dispatch(server.Actions.backendDecks({ deckList: create(Response_DeckListSchema, {
      root: { items: [{ id: 7, name: 'taken', file: {} }] },
    }) }));
  });
  act(() => migration.toggle([migration.previews[0].id], false));
  expect(migration.plan.uploads.map((upload) => upload.name)).toEqual(['counter']);
  expect(migration.lookupFailure).toBe('failed');

  vi.mocked(lookupCards).mockResolvedValueOnce(new Map([
    ['Negate', { found: true, source: 'scryfall', name: 'Negate', colors: ['U'], printings: [] }],
  ]));
  await act(() => migration.recheckCards());
  expect(vi.mocked(lookupCards).mock.lastCall?.[0]).toEqual([{ name: 'Negate' }]);
  expect(migration.lookupFailure).toBeNull();
  expect(migration.previews.map((preview) => preview.uncheckedCount)).toEqual([4, 0, 1]);

  const calls = vi.mocked(lookupCards).mock.calls.length;
  await act(() => migration.recheckCards());
  expect(lookupCards).toHaveBeenCalledTimes(calls);
  act(() => migration.toggle([migration.previews[0].id], true));
  expect(migration.lookupFailure).toBe('failed');
});

it.each(['guest', 'nothing selected'])('reports no failed lookup when no deck would be uploaded: %s', async (reason) => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(lookupCards).mockRejectedValueOnce(new Error('database closed'));
  await previewed(reason === 'guest' ? connectedState : registered);
  if (reason !== 'guest') {
    act(() => migration.toggle([migration.previews[0].id], false));
  }
  expect(migration.previews[0].uncheckedCount).toBe(6);
  expect(migration.lookupFailure).toBeNull();
  log.mockRestore();
});

it('keeps a known card and its unverified printing through a failed retry, uploads both and says so', async () => {
  const bolt: LookupResult = {
    found: true, source: 'dexie', name: 'Lightning Bolt', colors: ['R'], printings: [{ set: 'M11', collectorNumber: '149' }],
  };
  vi.mocked(lookupCards).mockResolvedValueOnce(new Map([['Lightning Bolt', { ...bolt, printingFailure: 'rateLimited' }]]));
  const { webClient, store } = await previewed(registered, [source('burn.txt', '4 Lightning Bolt (LEA) 161')]);
  act(() => migration.setDestination(''));
  expect(migration.previews[0]).toMatchObject({ unknownCount: 0, uncheckedCount: 0, uncheckedPrintingCount: 4 });
  expect(migration.lookupFailure).toBe('rateLimited');

  vi.mocked(lookupCards).mockResolvedValueOnce(new Map([
    ['Lightning Bolt', { found: false, source: 'unknown', name: 'Lightning Bolt', printings: [], failure: 'failed' }],
  ]));
  await act(() => migration.recheckCards());
  expect(vi.mocked(lookupCards).mock.lastCall?.[0]).toEqual([{ name: 'Lightning Bolt', set: 'LEA', collectorNumber: '161' }]);
  expect(migration.previews[0]).toMatchObject({ uncheckedCount: 0, uncheckedPrintingCount: 4 });

  let started!: Promise<void>;
  act(() => {
    started = migration.start();
  });
  await waitFor(() => expect(webClient.request.session.deckUpload).toHaveBeenCalledOnce());
  const [path, , xml, , colors, requestId] = vi.mocked(webClient.request.session.deckUpload).mock.calls[0];
  expect(parseCod(xml).cards[0]).toMatchObject({ quantity: 4, set: 'LEA', collectorNumber: '161' });
  expect(colors).toBe('R');
  act(() => store.dispatch(server.Actions.deckUpload({
    path, requestId, treeItem: create(ServerInfo_DeckStorage_TreeItemSchema, { id: 42, name: 'burn', file: {} }),
  })));
  await act(() => started);
  expect(migration.result?.decks?.imported[0]).toMatchObject({ uncheckedCount: 0, uncheckedPrintingCount: 4 });
});

it('clears an unverified printing once a retry confirms it', async () => {
  const bolt: LookupResult = { found: true, source: 'dexie', name: 'Lightning Bolt', printings: [] };
  vi.mocked(lookupCards).mockResolvedValueOnce(new Map([['Lightning Bolt', { ...bolt, printingFailure: 'failed' }]]));
  await previewed(registered, [source('burn.txt', '4 Lightning Bolt (LEA) 161')]);
  vi.mocked(lookupCards).mockResolvedValueOnce(new Map([['Lightning Bolt', bolt]]));
  await act(() => migration.recheckCards());
  expect(migration.previews[0].uncheckedPrintingCount).toBe(0);
  expect(migration.lookupFailure).toBeNull();
});
