import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { generatePath, Route, Routes } from 'react-router-dom';

import {
  Command_DeckDownload_ext,
  Command_DeckUpload_ext,
  Response_DeckUpload_ext,
  Response_DeckUploadSchema,
} from '@cockatrice/sockatrice/generated';
import { DeckEditor } from '@app/features/decks';
import { stageDeckDocument } from '@app/services';
import { RouteEnum } from '@app/types';

import { findLastSessionCommand } from '../helpers/command-capture';
import { buildResponse, buildResponseMessage, deliverMessage, make } from '../helpers/protobuf-builders';
import { connectAndLogin } from '../helpers/setup';
import { LocationProbe } from './deckHelpers';
import { renderFeatureScreen } from './helpers';

const GAME_DECK = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<cockatrice_deck version="1">',
  '<deckname>Burn</deckname>',
  '<zone name="main">',
  '<card number="4" name="Lightning Bolt" setShortName="M11" collectorNumber="149" uuid="bolt-uuid"/>',
  '</zone>',
  '</cockatrice_deck>',
].join('');

beforeEach(() => {
  vi.useRealTimers();
  connectAndLogin();
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
});

function renderDraft() {
  const route = generatePath(RouteEnum.DECK_DRAFT, { token: stageDeckDocument(GAME_DECK) });
  renderFeatureScreen(
    <>
      <LocationProbe />
      <Routes>
        <Route path={RouteEnum.DECK} element={<DeckEditor />} />
        <Route path={RouteEnum.DECK_DRAFT} element={<DeckEditor />} />
      </Routes>
    </>,
    route,
  );
  return route;
}

describe('deck draft route (integration)', () => {
  it('opens a staged game deck in the editor without downloading a stored deck', async () => {
    renderDraft();

    expect(await screen.findByDisplayValue('Burn', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getAllByText('Lightning Bolt').length).toBeGreaterThan(0);
    expect(() => findLastSessionCommand(Command_DeckDownload_ext)).toThrow(/No outbound session command/);
  });

  it('stores the draft on its first edit as a new root deck that keeps every printing field', async () => {
    renderDraft();
    const name = await screen.findByDisplayValue('Burn', {}, { timeout: 5000 });
    await waitFor(() => expect(name).toBeEnabled());

    fireEvent.change(name, { target: { value: 'Burn v2' } });

    const upload = await waitFor(() => findLastSessionCommand(Command_DeckUpload_ext), { timeout: 5000 });
    expect(upload.value.path).toBe('');
    expect(upload.value.deckId).toBe(0);
    expect(upload.value.deckList).toContain('<deckname>Burn v2</deckname>');
    expect(upload.value.deckList).toMatch(
      /name="Lightning Bolt"[^>]*setShortName="M11"[^>]*collectorNumber="149"[^>]*uuid="bolt-uuid"/,
    );
  });

  it('keeps the edited draft after an upload returns ID zero and lets the user retry', async () => {
    const route = renderDraft();
    const name = await screen.findByDisplayValue('Burn', {}, { timeout: 5000 });
    await waitFor(() => expect(name).toBeEnabled());
    fireEvent.change(name, { target: { value: 'Burn v2' } });

    function acknowledge(cmdId: number, id: number) {
      act(() => deliverMessage(buildResponseMessage(buildResponse({
        cmdId,
        ext: Response_DeckUpload_ext,
        value: make(Response_DeckUploadSchema, { newFile: { id, name: 'Burn v2', file: { creationTime: 1000 } } }),
      }))));
    }

    const first = await waitFor(() => findLastSessionCommand(Command_DeckUpload_ext), { timeout: 5000 });
    acknowledge(first.cmdId, 0);
    const retry = await screen.findByRole('button', { name: 'DeckHeader.retrySave' });
    expect(screen.getByTestId('location')).toHaveTextContent(route);
    expect(screen.getByDisplayValue('Burn v2')).toBeEnabled();

    fireEvent.click(retry);
    await waitFor(() => expect(findLastSessionCommand(Command_DeckUpload_ext).cmdId).not.toBe(first.cmdId), { timeout: 5000 });
    const second = findLastSessionCommand(Command_DeckUpload_ext);
    expect(second.value).toEqual(first.value);
    acknowledge(second.cmdId, 42);
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/deck/42'));
  });
});
