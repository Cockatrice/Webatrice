import { act, renderHook, waitFor } from '@testing-library/react';



const hoisted = vi.hoisted(() => ({

  db: {

    listSources: vi.fn(),

    summary: vi.fn(),

    getLastUpdateCheck: vi.fn(),

    reload: vi.fn(),

    removeSource: vi.fn(),

    resolveUnknownSets: vi.fn(),

  },

  updates: { updateTokens: vi.fn(), updateSpoilers: vi.fn(), checkCardDatabase: vi.fn() },

  importCustomSetFiles: vi.fn(),

}));



vi.mock('@app/services', async (importOriginal) => ({

  ...(await importOriginal<typeof import('@app/services')>()),

  cardDatabaseService: hoisted.db,

  importCustomSetFiles: hoisted.importCustomSetFiles,

}));

vi.mock('./CardUpdateService', async (importOriginal) => ({

  ...(await importOriginal<typeof import('./CardUpdateService')>()),

  cardUpdateService: hoisted.updates,

}));



import { UpdateFetchError } from './CardUpdateService';

import { useCardDatabaseOverview } from './useCardDatabaseOverview';



const summary = { cards: 10, sets: 2, tokens: 3, formats: 1 };

const rebuild = (unknownSets: string[] = [], allNewSetsEnabled = false) => ({ summary, unknownSets, allNewSetsEnabled });



async function renderLoaded() {

  hoisted.db.listSources.mockResolvedValue([{ id: 'main', kind: 'main', fileName: 'cards.xml' }]);

  hoisted.db.summary.mockResolvedValue(summary);

  hoisted.db.getLastUpdateCheck.mockResolvedValue('2026-10-01T00:00:00.000Z');

  const hook = renderHook(() => useCardDatabaseOverview());

  await waitFor(() => expect(hook.result.current.loading).toBe(false));

  return hook;

}



describe('useCardDatabaseOverview', () => {

  it('loads sources, counts and the last update check', async () => {

    const { result } = await renderLoaded();

    expect(result.current.sources).toHaveLength(1);

    expect(result.current.summary).toEqual(summary);

    expect(result.current.lastUpdateCheck).toBe('2026-10-01T00:00:00.000Z');

  });



  it('runs one action at a time, even before the buttons are disabled', async () => {
    let finish = () => {};
    hoisted.db.removeSource.mockImplementation(() => new Promise((resolve) => {
      finish = () => resolve(rebuild());
    }));
    const { result } = await renderLoaded();

    let actions: Promise<void>[] = [];
    act(() => {
      const { removeSource, reload } = result.current;
      actions = [removeSource('a'), removeSource('b'), reload()];
    });
    await act(async () => {
      finish();
      await Promise.all(actions);
    });
    expect(hoisted.db.removeSource.mock.calls).toEqual([['a']]);
    expect(hoisted.db.reload).not.toHaveBeenCalled();
    expect(result.current.busy).toBeNull();

    hoisted.db.removeSource.mockResolvedValue(rebuild());
    await act(() => result.current.removeSource('b'));
    expect(hoisted.db.removeSource).toHaveBeenLastCalledWith('b');
  });

  it('reloads and raises the new-sets question', async () => {

    hoisted.db.reload.mockResolvedValue(rebuild(['NEO']));

    const { result } = await renderLoaded();



    await act(async () => {

      await result.current.reload();

    });

    expect(result.current.unknownSets).toEqual(['NEO']);

    expect(result.current.message).toEqual({ severity: 'success', key: 'reloaded', params: summary });

    expect(result.current.busy).toBeNull();

  });



  it('imports picked files as custom sets and reports the summary', async () => {

    hoisted.importCustomSetFiles.mockResolvedValue({

      imported: [{ name: 'cube.xml' }],

      skipped: [{ name: 'old.xml', reason: 'duplicate' }],

      failed: [],

      unknownSets: ['CUB'],

      counts: summary,

    });

    const { result } = await renderLoaded();

    const files = [new File(['x'], 'cube.xml')];



    await act(async () => {

      await result.current.addCustomFiles(files);

    });

    expect(hoisted.importCustomSetFiles).toHaveBeenCalledWith(files);

    expect(result.current.unknownSets).toEqual(['CUB']);

    expect(result.current.message).toEqual({

      severity: 'success',

      text: 'ImportSummary.imported.cardFiles ImportSummary.duplicates',

    });

  });



  it('warns about files it could not import', async () => {

    hoisted.importCustomSetFiles.mockResolvedValue({

      imported: [],

      skipped: [],

      failed: [{ name: 'broken.xml', reason: 'invalid' }],

      unknownSets: [],

      counts: null,

    });

    const { result } = await renderLoaded();



    await act(async () => {

      await result.current.addCustomFiles([new File(['x'], 'broken.xml')]);

    });

    expect(result.current.message).toEqual({

      severity: 'warning',

      text: 'ImportSummary.imported.cardFiles ImportSummary.problem.invalid.cardFiles',

    });

  });



  it('reports an offline update without touching the database', async () => {

    hoisted.updates.updateTokens.mockRejectedValue(new UpdateFetchError('https://x/tokens.xml'));

    const { result } = await renderLoaded();



    await act(async () => {

      await result.current.updateTokens();

    });

    expect(result.current.message).toEqual({ severity: 'error', key: 'offline', params: { url: 'https://x/tokens.xml' } });

  });



  it.each([
    [new UpdateFetchError('https://x/tokens.xml', 503), 'httpError', { status: 503, url: 'https://x/tokens.xml' }],
    [new UpdateFetchError('https://x/tokens.xml', undefined, 'tooLarge'), 'tooLarge', { url: 'https://x/tokens.xml' }],
    [new UpdateFetchError('https://x/tokens.xml', undefined, 'unreadable'), 'unreadable', { url: 'https://x/tokens.xml' }],
    [new Error('disk full'), 'failed', undefined],
    [new DOMException('full', 'QuotaExceededError'), 'storageFull', undefined],
  ])('explains a failed update: %s', async (failure, key, params) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      hoisted.updates.updateTokens.mockRejectedValue(failure);
      const { result } = await renderLoaded();

      await act(() => result.current.updateTokens());
      expect(result.current.message).toEqual({ severity: 'error', key, params });
      expect(log.mock.calls).toEqual(key === 'unreadable'
        ? [['Could not read a card download', 'https://x/tokens.xml', 'unknown reason']]
        : failure instanceof UpdateFetchError ? [] : [['Card database action failed', failure]]);
    } finally {
      log.mockRestore();
    }
  });

  it('logs why a download could not be read, by reason and address only', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    hoisted.updates.updateTokens.mockRejectedValue(
      new UpdateFetchError('https://x/tokens.xml', undefined, 'unreadable', { cause: new Error('Cockatrice XML is malformed') }),
    );
    const { result } = await renderLoaded();
    await act(() => result.current.updateTokens());
    expect(log.mock.calls).toEqual([['Could not read a card download', 'https://x/tokens.xml', 'Cockatrice XML is malformed']]);
    log.mockRestore();
  });

  it('maps spoiler and card-check outcomes to messages', async () => {

    hoisted.updates.updateSpoilers.mockResolvedValue({ status: 'season-ended', removed: true });

    hoisted.updates.checkCardDatabase.mockResolvedValue({ latestVersion: '5.3', installedVersion: '5.2', updateAvailable: true });

    const { result } = await renderLoaded();



    await act(async () => {

      await result.current.updateSpoilers();

    });

    expect(result.current.message).toEqual({ severity: 'info', key: 'spoilerSeasonEndedRemoved' });



    await act(async () => {

      await result.current.checkCardDatabase();

    });

    expect(result.current.message).toEqual({

      severity: 'info',

      key: 'cardUpdateAvailable',

      params: { latest: '5.3', installed: '5.2' },

    });

  });



  it.each([
    ['enable-always', 'storageFullPartly'],
    ['enable', 'storageFull'],
    ['keep-disabled', 'storageFull'],
  ] as const)('says what a full browser may have saved of the answer %s, and keeps the question', async (answer, key) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    hoisted.db.resolveUnknownSets.mockRejectedValue(new DOMException('full', 'QuotaExceededError'));
    const { result } = await renderLoaded();
    act(() => result.current.showUnknownSets(['NEO']));
    await act(() => result.current.answerUnknownSets(answer));
    expect(result.current.message).toEqual({ severity: 'error', key });
    expect(result.current.unknownSets).toEqual(['NEO']);
    log.mockRestore();
  });

  it('answers the new-sets question', async () => {

    hoisted.db.resolveUnknownSets.mockResolvedValue(undefined);

    const { result } = await renderLoaded();

    act(() => result.current.showUnknownSets(['NEO']));



    await act(async () => {

      await result.current.answerUnknownSets('enable-always');

    });

    expect(hoisted.db.resolveUnknownSets).toHaveBeenCalledWith('enable-always');

    expect(result.current.unknownSets).toEqual([]);

  });

});

