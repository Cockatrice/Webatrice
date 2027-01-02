import { Profiler } from 'react';
import { act, screen } from '@testing-library/react';
import { games } from '@cockatrice/datatrice';
import { makeCard } from '@cockatrice/datatrice/testing';
import { ZoneName } from '@cockatrice/sockatrice';

import { createMockWebClient, renderWithProviders } from '../../../../__test-utils__';
import { buildSeatGameState } from '../../__test-utils__/seatFixtures';
import { BoardPreviewSync } from './BoardPreviewSync';
import { createCardPreviewStore, useCardPreview } from './CardPreviewContext';

const OGRE = makeCard({ id: 10, name: 'Gray Ogre' });
const BEARS = makeCard({ id: 11, name: 'Grizzly Bears' });

function Reader() {
  return <div data-testid="preview">{useCardPreview()?.name ?? 'none'}</div>;
}

describe('BoardPreviewSync', () => {
  it('draws nothing again for changes to cards that are not being previewed', async () => {
    const previewStore = createCardPreviewStore();
    const onRender = vi.fn();
    const { store } = renderWithProviders(
      <Profiler id="previews" onRender={onRender}>
        <BoardPreviewSync store={previewStore} />
        <Reader />
      </Profiler>,
      {
        preloadedState: buildSeatGameState({ localPlayerId: 1, seats: [{ playerId: 1, table: [OGRE, BEARS] }] }),
        webClient: createMockWebClient(), previewStore,
      },
    );
    await act(async () => previewStore.setHoveredCard({ name: 'Gray Ogre', source: '1-table-10' }));
    onRender.mockClear();
    const tap = (cardId: number, fields: object) => act(async () => {
      store.dispatch(games.Actions.cardFieldsUpdated({ gameId: 1, playerId: 1, zoneName: ZoneName.TABLE, cardId, fields }));
    });
    await tap(BEARS.id, { tapped: true });
    await tap(BEARS.id, { faceDown: true });
    expect(onRender).not.toHaveBeenCalled();
    await tap(OGRE.id, { faceDown: true });
    expect(screen.getByTestId('preview')).toHaveTextContent('none');
  });

  it('drops a card that had already gone when it was previewed', async () => {
    const previewStore = createCardPreviewStore();
    renderWithProviders(<><BoardPreviewSync store={previewStore} /><Reader /></>, {
      preloadedState: buildSeatGameState({ localPlayerId: 1, seats: [{ playerId: 1, table: [OGRE] }] }),
      webClient: createMockWebClient(), previewStore,
    });
    await act(async () => previewStore.setHoveredCard({ name: 'Grizzly Bears', source: '1-table-11' }));
    expect(screen.getByTestId('preview')).toHaveTextContent('none');
    await act(async () => previewStore.setHoveredCard({ name: 'From the log' }));
    expect(screen.getByTestId('preview')).toHaveTextContent('From the log');
  });
});
