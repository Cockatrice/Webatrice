import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { combineReducers } from '@reduxjs/toolkit';

import { server } from '@cockatrice/datatrice';
import { WebsocketTypes } from '@cockatrice/sockatrice/types';
import { parseCod } from '@app/services';
import { rootReducerMap, type RootState } from '@app/store';

import { connectedState, createMockWebClient } from '../../../__test-utils__';
import { makeReduxWebClientHookWrapper } from '../../../__test-utils__/makeHookWrapper';
import { clearDeckEditorCache } from '../deckEditorCache';
import { exceedsDeckStorageLimit } from '../deckStorageSize';
import type { DeckStorageEditKind } from '../deckStorageEdits';
import { readDeckTags } from '../deckTags';
import type { HydratedDeck } from '../types';
import { DeckStorageEditDialog } from './DeckStorageEditDialog';

vi.mock('../hydrate', () => ({
  hydrateDeck: async (parsed: HydratedDeck) => ({
    ...parsed, format: 'modern', cards: parsed.cards.map((card) => ({ ...card, lookupSource: 'unknown' })),
  }),
}));
vi.mock('../deckStorageSize', () => ({ exceedsDeckStorageLimit: vi.fn() }));

// What the server stores, by the kind of edit that changes it. '' is a deck without a banner.
type Stored = Record<DeckStorageEditKind, string>;
const CARDS = ['Ash', 'Birch', 'Cedar', 'Date', 'Elm', 'Fir', 'Gum', 'Holly'];
const file = ({ rename, tags, banner }: Stored) => `<?xml version="1.0"?><cockatrice_deck><deckname>${rename}</deckname>`
  + `<bannerCard providerId="">${banner}</bannerCard><comments/>`
  + `<tags>${tags.split(',').map((tag) => `<tag>${tag}</tag>`).join('')}</tags>`
  + `<zone name="main">${CARDS.map((name) => `<card number="1" name="${name}"/>`).join('')}</zone></cockatrice_deck>`;
const stored = (xml: string): Stored => {
  const deck = parseCod(xml);
  return { rename: deck.name, tags: readDeckTags(deck.tagsXml).join(','), banner: deck.bannerCard ?? '' };
};

const FIELDS: Record<DeckStorageEditKind, { read: () => string; write: (value: string) => void }> = {
  rename: {
    read: () => screen.getByRole<HTMLInputElement>('textbox', { name: 'DeckStorageEditDialog.name' }).value,
    write: (value) => fireEvent.change(screen.getByRole('textbox', { name: 'DeckStorageEditDialog.name' }), { target: { value } }),
  },
  tags: {
    read: () => within(screen.getByRole('list', { name: 'DeckTags.label' })).getAllByRole('listitem').map((li) => li.textContent).join(','),
    write: (value) => {
      const box = screen.getByRole('combobox', { name: 'DeckTags.add' });
      fireEvent.change(box, { target: { value } });
      fireEvent.submit(box);
      screen.getAllByRole('button', { name: 'DeckTags.remove' }).slice(0, -1).forEach(() => {
        fireEvent.click(screen.getAllByRole('button', { name: 'DeckTags.remove' })[0]);
      });
    },
  },
  banner: {
    read: () => {
      const { value } = screen.getByRole<HTMLSelectElement>('combobox', { name: 'DeckBanner.label' });
      return value && (JSON.parse(value) as string[])[0];
    },
    write: (value) => fireEvent.change(screen.getByRole('combobox', { name: 'DeckBanner.label' }), {
      target: { value: value && JSON.stringify([value, '']) },
    }),
  },
};

const EDITS = [
  { edit: 'rename', kind: 'rename', other: 'tags', value: (n: number) => `Mine ${n}` },
  { edit: 'tags', kind: 'tags', other: 'banner', value: (n: number) => `mine${n}` },
  { edit: 'banner', kind: 'banner', other: 'rename', value: (n: number) => CARDS[n + 1] },
  { edit: 'banner removal', kind: 'banner', other: 'tags', value: (n: number) => (n % 2 ? '' : CARDS[n + 1]) },
] as const;

const STEPS = [
  'fail', // Change the field and save. The server refuses it.
  'fail again', // Save without changing the field. The server refuses it.
  'answer lost', // Change the field and save. The server stores it, but the answer never arrives.
  'too large', // Change the field and save. The file is too large to send.
  'no download', // Change the field and save. The stored file cannot be fetched.
  'conflict', // Change the field and save. Someone else has changed the same field.
  'others changed', // Change the field and save. Someone else changed other fields, and the server refuses it.
  'refresh, same changed', // Someone else changes the same field, and the deck list is read again behind the dialog.
  'refresh, others changed', // The same, but they change the other fields.
  'discard',
  'reopen', // Close the dialog and pick the same action.
  'switch', // Close the dialog and pick another action.
] as const;
type Step = typeof STEPS[number];

async function walk({ kind: firstKind, other, value }: typeof EDITS[number], steps: readonly Step[], end: 'save' | 'discard') {
  clearDeckEditorCache();
  vi.mocked(exceedsDeckStorageLimit).mockReturnValue(false);
  const client = createMockWebClient();
  const { deckDownload, deckUpdate } = client.request.session;
  const { Wrapper, store } = makeReduxWebClientHookWrapper<RootState>({
    reducer: combineReducers(rootReducerMap), preloadedState: connectedState as RootState, webClient: client,
  });

  // The model: what is stored, what this dialog and the deck list last read, and what the player should see.
  let changes = 0;
  let onServer: Stored = { rename: 'Deck', tags: 'first', banner: 'Ash' };
  let read = onServer;
  let listed = onServer;
  let picked: DeckStorageEditKind = firstKind;
  // `basis` is what the field held on the server when the player made the edit.
  let failed: { kind: DeckStorageEditKind; value: string; basis: string } | null = null;
  let shown = onServer[picked];

  const onClose = vi.fn();
  let view!: ReturnType<typeof render>;
  const open = async () => {
    const deck = { id: 7, name: 'Deck', path: '', creationTime: 0, visibility: 'private', colorIdentity: '' } as const;
    view = render(<DeckStorageEditDialog
      kind={picked} deck={deck} xml={file(listed)} onClose={onClose} onSaved={(_, xml) => {
        listed = stored(xml);
      }}
    />, { wrapper: Wrapper });
    await waitFor(() => FIELDS[active()].read());
  };
  const settle = () => act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const active = () => failed?.kind ?? picked;
  const submit = () => fireEvent.click(screen.getByRole('button', {
    name: failed ? 'DeckStorageEditDialog.retry' : 'DeckStorageEditDialog.save',
  }));
  const serve = () => {
    store.dispatch(server.Actions.deckDownloaded({
      deckId: 7, deck: file(onServer), requestId: vi.mocked(deckDownload).mock.lastCall![1]!,
    }));
    return settle();
  };
  // The dialog refuses to save over a field that changed since it was read, and shows the stored values instead.
  const refused = (kind: DeckStorageEditKind) => {
    const conflict = (failed?.basis ?? read[kind]) !== onServer[kind];
    read = onServer;
    if (conflict) {
      failed = null;
      shown = onServer[picked];
      expect(listed).toEqual(onServer);
      expect(screen.getByRole('alert')).toHaveTextContent('DeckStorageEditDialog.changedElsewhere');
    }
    return conflict;
  };
  const changeElsewhere = (kind: DeckStorageEditKind, field: 'same' | 'others') => {
    onServer = field === 'same'
      ? { ...onServer, [kind]: kind === 'banner' ? CARDS[7 - changes] : `theirs${changes}` }
      : { rename: `Other ${changes}`, tags: `other${changes}`, banner: CARDS[7 - changes], [kind]: onServer[kind] };
  };
  const check = () => {
    expect(screen.getByRole('dialog', { name: `DeckStorageEditDialog.title.${active()}` })).toBeInTheDocument();
    expect(FIELDS[active()].read()).toBe(shown);
    expect(screen.queryAllByRole('button', { name: 'DeckStorageEditDialog.discard' })).toHaveLength(failed ? 1 : 0);
  };

  await open();
  for (const step of steps) {
    if (step === 'discard') {
      if (!failed) {
        return cleanup();
      }
      fireEvent.click(screen.getByRole('button', { name: 'DeckStorageEditDialog.discard' }));
      failed = null;
      shown = read[picked];
    } else if (step === 'refresh, same changed' || step === 'refresh, others changed') {
      changes += 1;
      changeElsewhere(active(), step === 'refresh, same changed' ? 'same' : 'others');
      listed = onServer;
    } else if (step === 'reopen' || step === 'switch') {
      view.unmount();
      picked = step === 'reopen' ? picked : picked === firstKind ? other : firstKind;
      read = listed;
      shown = failed?.value ?? read[picked];
      await open();
    } else {
      const kind = active();
      changes += 1;
      if (step !== 'fail again') {
        shown = kind === firstKind ? value(changes) : EDITS.find((edit) => edit.kind === kind)!.value(changes);
        FIELDS[kind].write(shown);
      }
      if (step === 'conflict' || step === 'others changed') {
        changeElsewhere(kind, step === 'conflict' ? 'same' : 'others');
      }
      vi.mocked(exceedsDeckStorageLimit).mockReturnValue(step === 'too large');
      const uploads = vi.mocked(deckUpdate).mock.calls.length;
      submit();
      if (step === 'no download') {
        act(() => store.dispatch(server.Actions.deckDownloadFailed({
          deckId: 7, requestId: vi.mocked(deckDownload).mock.lastCall![1]!, responseCode: 3, failure: WebsocketTypes.CommandFailure.Timeout,
        })));
        await settle();
        failed = failed && { ...failed, value: shown };
      } else {
        await serve();
        if (refused(kind)) {
          expect(deckUpdate).toHaveBeenCalledTimes(uploads);
        } else if (step === 'too large') {
          expect(deckUpdate).toHaveBeenCalledTimes(uploads);
          failed = { kind, value: shown, basis: onServer[kind] };
        } else if (vi.mocked(deckUpdate).mock.calls.length > uploads) {
          expect(stored(vi.mocked(deckUpdate).mock.lastCall![1])).toEqual({ ...onServer, [kind]: shown });
          // The dialog keeps showing the edit while it is being sent.
          expect(FIELDS[kind].read()).toBe(shown);
          act(() => vi.mocked(deckUpdate).mock.lastCall![4]!({ responseCode: 3 }));
          await settle();
          failed = { kind, value: shown, basis: onServer[kind] };
          if (step === 'answer lost') {
            onServer = { ...onServer, [kind]: shown };
          }
        } else {
          // Nothing changed, so there was nothing to send.
          expect(shown).toBe(onServer[kind]);
          expect(onClose).toHaveBeenCalled();
          return cleanup();
        }
      }
    }
    check();
  }

  if (end === 'discard' && failed) {
    fireEvent.click(screen.getByRole('button', { name: 'DeckStorageEditDialog.discard' }));
    failed = null;
    shown = read[picked];
    check();
  }
  // Whatever happened before, saving sends the value on screen and leaves everything else as it is stored.
  vi.mocked(exceedsDeckStorageLimit).mockReturnValue(false);
  const kind = active();
  const uploads = vi.mocked(deckUpdate).mock.calls.length;
  submit();
  await serve();
  if (refused(kind)) {
    expect(deckUpdate).toHaveBeenCalledTimes(uploads);
    check();
  } else {
    if (vi.mocked(deckUpdate).mock.calls.length > uploads) {
      expect(stored(vi.mocked(deckUpdate).mock.lastCall![1])).toEqual({ ...onServer, [kind]: shown });
      act(() => vi.mocked(deckUpdate).mock.lastCall![4]!(null));
    } else {
      expect(shown).toBe(onServer[kind]);
    }
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  }
  cleanup();
}

const ORDERS: Step[][] = [
  ['fail', 'conflict'],
  ['fail', 'fail', 'conflict', 'reopen'],
  ['too large', 'conflict', 'fail'],
  ['fail', 'discard'],
  ['fail', 'switch', 'discard', 'fail'],
  ['fail', 'switch', 'others changed', 'discard'],
  ['others changed', 'switch', 'conflict'],
  ['fail', 'no download', 'reopen'],
  ['too large', 'fail again', 'discard', 'switch'],
  ['conflict', 'others changed', 'fail again'],
  ['answer lost', 'discard'],
  ['answer lost', 'switch', 'fail again'],
  ['fail', 'refresh, same changed', 'reopen'],
  ['too large', 'refresh, same changed', 'switch'],
  ['fail', 'refresh, others changed', 'reopen'],
];
const everyOrder = (length: number): Step[][] => (length
  ? everyOrder(length - 1).flatMap((order) => STEPS.map((step) => [...order, step]))
  : [[]]);
// ORDERS_LENGTH=3 tries every order of three steps, which takes some minutes.
const orders = process.env.ORDERS_LENGTH ? everyOrder(Number(process.env.ORDERS_LENGTH)) : ORDERS;

it.each(EDITS)('shows and saves the right value after failures, retries, discards and conflicts: $edit', async (edit) => {
  const wrong: string[] = [];
  for (const steps of orders) {
    for (const end of ['save', 'discard'] as const) {
      try {
        await walk(edit, steps, end);
      } catch (error) {
        cleanup();
        wrong.push(`${steps.join(' > ')} > ${end}: ${(error as Error).message.split('\n')[0]}`);
      }
    }
  }
  expect(wrong).toEqual([]);
}, process.env.ORDERS_LENGTH ? 3_600_000 : 20_000);
