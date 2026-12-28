import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { create } from '@bufbuild/protobuf';

import GamesList from '../../../src/features/rooms/components/GamesList';
import CreateGameDialog from '../../../src/features/rooms/dialogs/CreateGameDialog/CreateGameDialog';
import { rooms } from '@cockatrice/datatrice';
import { ServerInfo_RoomSchema } from '@cockatrice/sockatrice/generated';
import { testI18n } from '../../../src/__test-utils__/renderWithProviders';
import messages from '../../../src/features/rooms/dialogs/CreateGameDialog/CreateGameDialog.i18n.json';

import { renderFeatureScreen, simulateLoggedIn, store } from './helpers';

beforeEach(() => {
  vi.useRealTimers();
  simulateLoggedIn();
  store.dispatch(rooms.Actions.joinRoom({
    roomInfo: create(ServerInfo_RoomSchema, {
      roomId: 1,
      name: 'Lobby',
      description: 'Test lobby',
      autoJoin: false,
      gameList: [],
      userList: [],
      gametypeList: [],
    }),
  }));
});

testI18n.addResourceBundle('en-US', 'translation', messages, true, true);

describe('Rooms components (integration)', () => {
  it('mounts GamesList with an empty room as a games grid under the quick-filter bar', () => {
    renderFeatureScreen(<GamesList room={rooms.Selectors.getRoom(store.getState(), 1)} />);

    expect(screen.getByRole('grid', { name: 'GamesList.heading' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'QuickFilterBar.search' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'QuickFilterBar.more' })).toBeInTheDocument();
    expect(screen.getByText('GamesList.empty')).toBeInTheDocument();
  });

  it('names the room in the open CreateGameDialog', () => {
    const room = rooms.Selectors.getRoom(store.getState(), 1);
    renderFeatureScreen(
      <CreateGameDialog
        isOpen
        roomName={room.info.name}
        gametypeMap={room.gametypeMap}
        onCancel={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog', { name: /Lobby/ })).toBeInTheDocument();
  });
});
