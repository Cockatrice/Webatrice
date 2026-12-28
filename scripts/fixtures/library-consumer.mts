import assert from 'node:assert/strict';
import { createElement, useContext, type ContextType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import { PROTOCOL_VERSION, SOCKATRICE_FEATURES, WebClient } from '@cockatrice/sockatrice';
import { WebsocketTypes } from '@cockatrice/sockatrice/types';
import {
  Command_CreateGameSchema, Event_ServerIdentificationSchema, ServerInfo_RoomSchema, ServerInfo_UserSchema,
  type Event_ServerIdentification, type ServerInfo_Room, type ServerInfo_User,
} from '@cockatrice/sockatrice/generated';
import { attachResponseHandlers, createStore, mergeSetFields, server, type games } from '@cockatrice/datatrice';
import { DatatriceProvider, WebClientContext, WebClientProvider, useAppSelector, useWebClient } from '@cockatrice/datatrice/react';
import { Phase, type App } from '@cockatrice/datatrice/types';
import { makeBanHistoryItem, makeUser, makeWarnHistoryItem } from '@cockatrice/datatrice/testing';

const store = createStore();
const state: games.GamesState = store.getState().games;
assert.ok(state);

const initial = store.getState();
function checkInitial<T>(selector: (state: typeof initial) => T, expected: NoInfer<T>) {
  assert.strictEqual(selector(initial), expected);
}
checkInitial(server.Selectors.getMessage, null);
checkInitial(server.Selectors.getName, null);
checkInitial(server.Selectors.getVersion, null);
checkInitial(server.Selectors.getSupportsPasswordHash, undefined);
checkInitial(server.Selectors.getDescription, null);
checkInitial(server.Selectors.getLoginFailureCode, null);
checkInitial(server.Selectors.getLoginDeniedEndTime, null);
checkInitial(server.Selectors.getLoginDeniedReason, null);
checkInitial(server.Selectors.getLoginLocalFailure, null);
checkInitial(server.Selectors.getUser, null);
checkInitial(server.Selectors.getRegistrationError, null);
checkInitial(server.Selectors.getRegistrationDeniedEndTime, null);

checkInitial(server.Selectors.getModeratorLastLogins, null);
checkInitial(server.Selectors.getCardArtRules, null);
checkInitial(server.Selectors.getServerStats, null);
checkInitial(server.Selectors.getBackendDecks, null);
checkInitial(server.Selectors.getDownloadedDeck, null);
checkInitial(server.Selectors.getDeckSharesMine, null);
checkInitial(server.Selectors.getDownloadedReplay, null);
checkInitial(server.Selectors.getServerShutdown, null);
checkInitial(server.Selectors.getReportStats, null);
checkInitial(server.Selectors.getReportReplay, null);
checkInitial(server.Selectors.getLastReportNotice, null);

checkInitial(state => server.Selectors.getBanHistoryByUser(state, 'test'), undefined);
checkInitial(state => server.Selectors.getWarnHistoryByUser(state, 'test'), undefined);
checkInitial(state => server.Selectors.getAdminNotesByUser(state, 'test'), undefined);

store.dispatch(server.Actions.banHistory({ userName: 'test', banHistory: [makeBanHistoryItem({ banReason: 'abuse' })] }));
store.dispatch(server.Actions.warnHistory({ userName: 'test', warnHistory: [makeWarnHistoryItem({ reason: 'spam' })] }));
store.dispatch(server.Actions.getAdminNotes({ userName: 'test', notes: '' }));
const loaded = store.getState();
assert.equal(server.Selectors.getBanHistoryByUser(loaded, 'test')?.[0].banReason, 'abuse');
assert.equal(server.Selectors.getWarnHistoryByUser(loaded, 'test')?.[0].reason, 'spam');
assert.equal(server.Selectors.getAdminNotesByUser(loaded, 'test'), '');

const params: App.CreateGameParams = {};
assert.equal(create(Command_CreateGameSchema, params).$typeName, 'Command_CreateGame');
const response: WebsocketTypes.IWebClientResponse = attachResponseHandlers(store);
const client = new WebClient(
  response,
  { clientid: 'test', clientver: '1', clientfeatures: [...SOCKATRICE_FEATURES] },
  { autojoinrooms: false, keepalive: 0 },
);
assert.equal(client.protocolVersion, PROTOCOL_VERSION);
assert.ok(WebsocketTypes.StatusEnum);
assert.equal(Phase.Untap, 0);

const room: ServerInfo_Room = create(ServerInfo_RoomSchema);
mergeSetFields(ServerInfo_RoomSchema, room, create(ServerInfo_RoomSchema, { name: 'test' }));
assert.equal(room.name, 'test');
assert.deepEqual(room.channelList, []);
const event: Event_ServerIdentification = create(Event_ServerIdentificationSchema);
assert.equal(event.supportsChallengeResponse, false);

const bytes = toBinary(ServerInfo_UserSchema, makeUser({ name: 'test' }));
const user: ServerInfo_User = fromBinary(ServerInfo_UserSchema, bytes);
store.dispatch(server.Actions.updateBuddyList({ buddyList: [user] }));

function WithoutProvider() {
  const expected: ContextType<typeof WebClientContext> = null;
  assert.strictEqual(useContext(WebClientContext), expected);
  return null;
}
assert.equal(renderToStaticMarkup(createElement(WithoutProvider)), '');

function Buddy() {
  assert.strictEqual(useWebClient(), client);
  return createElement('b', null, useAppSelector(server.Selectors.getBuddyList).test.name);
}
const provider = createElement(DatatriceProvider, {
  store,
  children: createElement(WebClientProvider, {
    config: client.clientConfig,
    options: client.clientOptions,
    client,
    children: createElement(Buddy),
  }),
});
assert.equal(renderToStaticMarkup(provider), '<b>test</b>');
WebClient.dispose();
