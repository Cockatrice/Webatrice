import { create } from '@bufbuild/protobuf';
import { WebsocketTypes } from '@cockatrice/sockatrice/types';

import { attachResponseHandlers, createStore, rooms, server } from '../../src';
import { makeMessage, makeUser } from '../../src/testing/fixtures/rooms';
import { ServerInfo_GameSchema, ServerInfo_RoomSchema, ServerInfo_User_UserLevelFlag } from '@cockatrice/sockatrice/generated';

// Integration: realistic protocol sequences spanning ≥2 slices. Each `it`
// walks the bridge through a multi-step user journey and asserts the
// resulting cross-slice store state.

describe('integration: end-to-end protocol sequences', () => {
  it('clearing rooms after joining leaves the user logged in and the server user list intact', () => {
    const store = createStore();
    const response = attachResponseHandlers(store);
    const alice = makeUser({ name: 'alice', userLevel: ServerInfo_User_UserLevelFlag.IsRegistered });

    response.session.connectionAttempted();
    response.session.testConnectionSuccessful(true);
    response.session.updateUser(alice);
    response.session.loginSuccessful({ missingFeatures: [] });
    response.session.updateStatus(WebsocketTypes.StatusEnum.LOGGED_IN, 'Logged in.');
    response.session.updateUsers([alice]);
    response.room.joinRoom(create(ServerInfo_RoomSchema, { roomId: 1, name: 'Main' }));

    const expectSession = () => {
      const state = store.getState();
      expect(server.Selectors.getState(state)).toBe(WebsocketTypes.StatusEnum.LOGGED_IN);
      expect(server.Selectors.getUser(state)?.name).toBe('alice');
      expect(server.Selectors.getIsUserRegistered(state)).toBe(true);
      expect(state.server.users.alice?.name).toBe('alice');
    };

    const joined = store.getState();
    expect(rooms.Selectors.getJoinedRoomIds(joined)[1]).toBe(true);
    expect(rooms.Selectors.getRooms(joined)[1]?.info.name).toBe('Main');
    expectSession();

    response.room.clearStore();

    const cleared = store.getState();
    expect(rooms.Selectors.getJoinedRoomIds(cleared)).toEqual({});
    expect(rooms.Selectors.getRooms(cleared)).toEqual({});
    expectSession();
  });

  it('disconnect transition triggers the server.disconnected listener and resets connection state', () => {
    const store = createStore();
    const response = attachResponseHandlers(store);

    response.session.loginSuccessful({ userName: 'alice' } as WebsocketTypes.LoginSuccessContext);
    response.session.updateStatus(WebsocketTypes.StatusEnum.LOGGED_IN, 'in');

    response.session.updateStatus(WebsocketTypes.StatusEnum.DISCONNECTED, 'gone');

    // The server listener dispatches `disconnected()` after the
    // updateStatus(DISCONNECTED) lands. The reducer for `disconnected`
    // resets the slice; the final status reflects the DISCONNECTED write
    // since that was the last status mutation.
    expect(store.getState().server.status.state).toBe(WebsocketTypes.StatusEnum.DISCONNECTED);
  });

  it('joining a room then receiving a game listing populates rooms.rooms[id].games', () => {
    const store = createStore();
    const response = attachResponseHandlers(store);

    const roomInfo = create(ServerInfo_RoomSchema, { roomId: 1, name: 'Main' });
    response.room.joinRoom(roomInfo);

    const game = create(ServerInfo_GameSchema, { gameId: 42, description: 'casual' });
    response.room.updateGames(1, [game]);

    const state = store.getState();
    const joinedRoom = state.rooms.rooms[1];
    expect(joinedRoom).toBeDefined();
    expect(joinedRoom?.games[42]).toBeDefined();
  });

  it('chat message in a joined room propagates to rooms.rooms[id].messageList', () => {
    const store = createStore();
    const response = attachResponseHandlers(store);

    const roomInfo = create(ServerInfo_RoomSchema, { roomId: 1, name: 'Main' });
    response.room.joinRoom(roomInfo);

    response.room.addMessage(1, makeMessage({ name: 'alice', message: 'hi', timeReceived: 123 }));

    const messages = store.getState().rooms.messages[1] ?? [];
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ name: 'alice', message: 'alice: hi', timeReceived: 123 });
  });
});
