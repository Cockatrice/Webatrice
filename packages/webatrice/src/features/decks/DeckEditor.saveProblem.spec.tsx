import { act, fireEvent, screen, within } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { create } from '@bufbuild/protobuf';
import { makeDeckList } from '@cockatrice/datatrice/testing';
import { ServerInfo_DeckStorage_FileSchema, ServerInfo_DeckStorage_TreeItemSchema } from '@cockatrice/sockatrice/generated';
import { connected31State, createMockWebClient, renderWithProviders } from '../../__test-utils__';
import DeckEditor from './DeckEditor';
import { clearDeckEditorCache, getCachedDeck, setCachedDeck } from './deckEditorCache';
import { deckSaveSignature } from './deckPersistence';
import { AUTOSAVE_DEBOUNCE_MS } from './hooks/useDeckAutosave';
import type { HydratedDeck } from './types';

function LocationProbe() {
  return <div data-testid="path">{useLocation().pathname}</div>;
}

const makeDeck = (name: string): HydratedDeck => ({ name, format: '', cards: [], meta: { v: 1, updatedAt: '' } });

/** A deck stored on the server whose last change was refused, with the prompt open because the player picked another deck. */
async function openPromptAfterFailedSave() {
  const webClient = createMockWebClient();
  const deckUpdate = vi.mocked(webClient.request.session.deckUpdate);
  for (const [id, name] of [[1, 'Current'], [2, 'Other']] as const) {
    const deck = makeDeck(name);
    setCachedDeck(id, { deck, savedSignature: deckSaveSignature(deck) });
  }
  renderWithProviders(
    <>
      <Routes><Route path="/deck/:deckId" element={<DeckEditor />} /></Routes>
      <LocationProbe />
    </>,
    {
      webClient,
      route: '/deck/1',
      preloadedState: {
        ...connected31State,
        server: {
          ...connected31State.server,
          backendDecks: makeDeckList({ root: { items: [create(ServerInfo_DeckStorage_TreeItemSchema, {
            id: 2, name: 'Other', file: create(ServerInfo_DeckStorage_FileSchema, {}),
          })] } }),
        } as never,
      },
    },
  );
  const settle = (failed: boolean) => act(async () => {
    deckUpdate.mock.calls.at(-1)![4]!(failed ? { responseCode: 3 } : null);
  });
  const later = () => act(async () => {
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS * 10);
  });
  const press = (name: string, within_: ReturnType<typeof within> = screen) => act(async () => {
    fireEvent.click(within_.getByRole('button', { name }));
  });
  const openPrompt = async () => {
    await press('DeckHeader.more');
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'OpenDeckButton.label' }));
    });
    await press('Other');
    return screen.getByRole('dialog', { name: 'OpenDeckButton.confirmTitle' });
  };
  await later();
  fireEvent.change(screen.getByRole('combobox', { name: /format/i }), { target: { value: 'modern' } });
  await later();
  expect(deckUpdate).toHaveBeenCalledTimes(1);
  await settle(true);
  return { deckUpdate, settle, later, press, openPrompt, prompt: await openPrompt() };
}

const path = () => screen.getByTestId('path').textContent;

describe('leaving a deck whose save failed', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearDeckEditorCache();
  });

  afterEach(() => {
    vi.useRealTimers();
    clearDeckEditorCache();
  });

  it('keeps the warning in the prompt, where only Save sends the deck, and stays when that fails too', async () => {
    const { deckUpdate, settle, later, press, openPrompt, prompt } = await openPromptAfterFailedSave();
    expect(within(prompt).getByRole('alert')).toHaveTextContent('DeckHeader.saveFailed');
    // Autosave is held here, so Retry would clear the warning without sending anything.
    expect(within(prompt).queryByRole('button', { name: 'DeckHeader.retrySave' })).not.toBeInTheDocument();
    await later();
    expect(deckUpdate).toHaveBeenCalledTimes(1);

    await press('OpenDeckButton.save', within(prompt));
    expect(deckUpdate).toHaveBeenCalledTimes(2);
    await settle(true);
    expect(path()).toBe('/deck/1');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('DeckHeader.saveFailed');

    await press('DeckHeader.retrySave');
    await later();
    expect(deckUpdate).toHaveBeenCalledTimes(3);
    await settle(true);

    await press('OpenDeckButton.save', within(await openPrompt()));
    expect(deckUpdate).toHaveBeenCalledTimes(4);
    await settle(false);
    expect(path()).toBe('/deck/2');
  });

  it('keeps the unsaved change and the warning on Cancel, and drops the change unsent on Discard', async () => {
    const { deckUpdate, later, press, openPrompt, prompt } = await openPromptAfterFailedSave();
    await press('OpenDeckButton.cancel', within(prompt));
    await later();
    expect(path()).toBe('/deck/1');
    expect(getCachedDeck(1)?.deck.format).toBe('modern');
    expect(within(screen.getByRole('alert')).getByRole('button', { name: 'DeckHeader.retrySave' })).toBeInTheDocument();

    await press('OpenDeckButton.discard', within(await openPrompt()));
    await later();
    expect(path()).toBe('/deck/2');
    expect(getCachedDeck(1)).toBeUndefined();
    expect(deckUpdate).toHaveBeenCalledTimes(1);
  });
});
