import '../../src/polyfills';

import { Suspense, useEffect, useState } from 'react';
import { create } from '@bufbuild/protobuf';
import type { Middleware } from '@reduxjs/toolkit';
import { games, rooms, server } from '@cockatrice/datatrice';
import {
  Event_FlipCardSchema, Event_GameStateChangedSchema, Event_NotifyUser_NotificationType, Event_NotifyUserSchema, Event_RoomSaySchema,
  Event_UserMessageSchema, ServerInfo_DeckStorage_FolderSchema, ServerInfo_PlayerPropertiesSchema,
  ServerInfo_User_UserLevelFlag as Level,
} from '@cockatrice/sockatrice/generated';
import { ZoneName } from '@cockatrice/sockatrice';
import { createRoot } from 'react-dom/client';

import { DatatriceProvider, WebClientProvider, useWebClient } from '@cockatrice/datatrice/react';
import {
  makeCard, makeDeckList, makeDeckTreeItem, makeReplayMatch, makeReport, makeUser, makeWarnHistoryItem, makeWarnListItem, makeZoneEntry,
} from '@cockatrice/datatrice/testing';
import { extensions, useAppDispatch } from '@app/store';
import { AppTheme } from '@app/components';
import { currentMaxExpandedChats, dispatchChatDock } from '@app/hooks';
import { REPLAY_LIBRARY_ROOT, ReplayFileDTO } from '@app/services';
import { CLIENT_CONFIG, CLIENT_OPTIONS } from '../../src/clientConfig';
import AppShell from '../../src/AppShell';
import CardPreviewPopupPage from '../../src/features/game/components/CardPreviewPopup/CardPreviewPopupPage';
import { connected31State, connectedWithRoomsState, disconnectedState } from '../../src/__test-utils__/storeFixtures';
import type { LayoutWindow } from '../fixtures/harness';
import { buildLayoutGame } from './fixture';
import { DASHBOARD_ENDPOINT, DASHBOARD_SERVER_NAME, buildDashboard, seedRecentDecks } from './dashboard';
import { setCachedDeck, setCachedDraft } from '../../src/features/decks/deckEditorCache';
import { deckSaveSignature } from '../../src/features/decks/deckPersistence';
import type { HydratedDeck } from '../../src/features/decks/types';

import '../../src/i18n';
import '../../src/index.css';

const query = new URLSearchParams(window.location.search);
const players = Number(query.get('players') ?? 4);
const spectator = query.get('as') === 'spectator';
const chatPeers = ['mainman879', 'Bobby4261789', 'Jsiggy54', 'GolbogDoomslay'];

Object.defineProperty(window, 'onbeforeunload', { configurable: true, get: () => null, set: () => undefined });
const route = query.get('route');
const dashboard = route === 'dashboard';
const replays = route === 'replays';
const deckSave = query.get('deckSave');
window.localStorage.setItem('webatrice.lastRoute', query.get('path') ?? (route === 'home' || dashboard ? '/'
  : route === 'room' ? '/room/1' : route === 'people' ? '/people' : route === 'deck' ? '/deck/draft/layout'
    : replays ? '/replays' : deckSave ? '/deck/5' : route === 'decks' ? '/decks' : '/game/1'));
if (route === 'deck') {
  setCachedDraft('layout', { name: '', meta: { v: 1, updatedAt: '2026-10-11T00:00:00Z' }, cards: [], format: '' });
}
if (deckSave) {
  const deck: HydratedDeck = {
    name: 'Bolts', meta: { v: 1, updatedAt: '2026-10-11T00:00:00Z' }, format: 'modern',
    cards: [{ name: 'Lightning Bolt', quantity: 2, category: 'main', lookupSource: 'unknown' }],
    ...(deckSave === 'tooLarge' && { playmatXml: `<playmatCard>${'x'.repeat(70_000)}</playmatCard>` }),
  };
  setCachedDeck(5, { deck, savedSignature: deckSaveSignature(deck) });
}

const game = buildLayoutGame({ players, spectator, started: !query.has('lobby'), busyStack: query.has('busyStack') });
const account = query.get('user');
const answering = account === 'registered' || account === 'admin';
const self = makeUser({
  name: spectator ? 'AzureJay' : 'Alex',
  ...(answering && { userLevel: Level.IsUser | Level.IsRegistered | (account === 'admin' ? Level.IsModerator | Level.IsAdmin : 0) }),
});
const seated = Object.values(game.players).map((p) => p.properties.userInfo!);
const users = Object.fromEntries(
  [self, ...chatPeers.map((name) => makeUser({ name })), ...seated].map((u) => [u.name, u]),
);
const base = connected31State;
// One of its three games is saved in this browser, which shows every button a replay can have.
const replayMatch = makeReplayMatch({
  gameId: 1, gameName: 'Pod night', roomName: 'Magic', playerNames: ['Alex', 'Kess'], doNotHide: true,
  timeStarted: Date.UTC(2024, 8, 25, 16, 30) / 1000, length: 3600,
  replayList: [1, 2, 3].map((replayId) => ({ replayId, replayName: `Game ${replayId}`, duration: 1200 })),
});
if (replays && !(await ReplayFileDTO.getAll()).length) {
  const origin = { endpoint: DASHBOARD_ENDPOINT, gameId: 1, replayId: 1 };
  await ReplayFileDTO.addReplay(REPLAY_LIBRARY_ROOT, 'replay_1.cor', new Uint8Array(1), origin);
}
const seed = dashboard ? buildDashboard(Object.values(users)) : null;
if (dashboard) {
  seedRecentDecks(self.name);
}
const storedDecks = makeDeckList({
  root: create(ServerInfo_DeckStorage_FolderSchema, {
    items: [
      makeDeckTreeItem({ id: 5, name: 'Bolts', file: { creationTime: 1 } }),
      makeDeckTreeItem({ id: 0, name: 'Modern', folder: { items: [] } }),
    ],
  }),
});
const signedInState = {
  ...base,
  server: seed ? {
    ...base.server,
    user: { ...self, userLevel: seed.users[self.name].userLevel },
    users: seed.users,
    buddyList: seed.buddyList,
    info: { ...base.server.info, name: DASHBOARD_SERVER_NAME, message: seed.message },
  } : {
    ...base.server, user: self, users: { ...base.server.users, ...users },
    // The server keeps replays only for registered users.
    ...(replays && { user: { ...self, userLevel: Level.IsUser | Level.IsRegistered } }),
    ...(query.has('storedDecks') && { backendDecks: storedDecks }),
  },
  rooms: seed ? {
    ...base.rooms,
    rooms: seed.rooms,
    joinedRoomIds: { 1: true },
    messages: { 1: [] },
    joinedGameIds: { 1: { 1: true } },
  } : query.get('route') === 'room' ? {
    ...connectedWithRoomsState.rooms,
    rooms: { 1: { ...connectedWithRoomsState.rooms.rooms[1], users: Object.fromEntries(
      Array.from({ length: 403 }, (_, index) => {
        const user = makeUser({ name: `person${index}` });
        return [user.name, user];
      }),
    ) } },
    messages: { 1: Array.from({ length: 320 }, (_, index) => ({
      ...create(Event_RoomSaySchema, {
        name: `speaker${index}`,
        message: `speaker${index}: line ${index} https://example.com/${index} @person1 ${'wrapped words '.repeat(index % 5 * 12)}`,
      }),
      id: index + 1000,
      timeReceived: 1,
    })) },
  } : { ...base.rooms, joinedGameIds: { 1: { 1: true } } },
  games: { ...base.games, games: { 1: game } },
};
const state = account === 'signedOut' ? disconnectedState : signedInState;

const keepSession: Middleware = () => next => action =>
  (server.Actions.initialized.match(action) ? action : next(action));

const layoutWindow = window as LayoutWindow;
layoutWindow.layoutHarness = {
  openChats: (open, minimised = 0) => {
    const names = chatPeers.slice(0, open + minimised);
    names.forEach((name) => dispatchChatDock({ type: 'open', name, max: currentMaxExpandedChats(name) }));
    names.slice(0, minimised).forEach((name) => dispatchChatDock({ type: 'minimise', name }));
  },
  closeChats: () => chatPeers.forEach((name) => dispatchChatDock({ type: 'close', name })),
  say: () => undefined,
  privateMessage: () => undefined,
  notice: () => undefined,
  reveal: () => undefined,
  showTopCards: () => undefined,
  awaitActivation: () => undefined,
  startGame: () => undefined,
  resync: () => undefined,
  setTurn: () => undefined,
  flipCard: () => undefined,
  discard: () => undefined,
  gameCommands: [],
  gameCalls: [],
  acceptLastCommand: () => undefined,
};

function DashboardEndpoint() {
  const client = useWebClient();
  useState(() => Object.defineProperty(client.socket, 'connectedEndpoint', { configurable: true, get: () => DASHBOARD_ENDPOINT }));
  return null;
}

function ReplayServer() {
  const dispatch = useAppDispatch();
  const client = useWebClient();
  useState(() => {
    const replayGetCode: typeof client.request.session.replayGetCode = (_gameId, onCodeReceived) => {
      setTimeout(() => onCodeReceived('1-abc'), 100);
    };
    const replayList = (requestId?: string) => dispatch(server.Actions.replayList({ matchList: [replayMatch], requestId }));
    const session = { ...client.request.session, replayList, replayGetCode };
    Object.defineProperty(client.request, 'session', { configurable: true, value: session });
  });
  return null;
}

// Answers late, as a server does, so what the request opens can't rely on the press that sent it.
function AccountServer() {
  const dispatch = useAppDispatch();
  const client = useWebClient();
  useState(() => {
    type Requests = typeof client.request;
    const later = (answer: () => void) => void setTimeout(answer, 100);
    const answers: { [Scope in 'session' | 'moderator' | 'admin']: Partial<Requests[Scope]> } = {
      session: {
        getUserInfo: (name, requestId) =>
          later(() => dispatch(server.Actions.getUserInfo({ userInfo: users[name || self.name], requestId }))),
        report: (_params, onSubmitted) => later(() => onSubmitted?.()),
      },
      moderator: {
        getAdminNotes: (userName, requestId) =>
          later(() => dispatch(server.Actions.getAdminNotes({ userName, notes: 'Be kind.', requestId }))),
        getBanHistory: (userName, requestId) =>
          later(() => dispatch(server.Actions.banHistory({ userName, banHistory: [], requestId }))),
        getWarnHistory: (userName, requestId) => later(() => dispatch(server.Actions.warnHistory({
          userName, requestId,
          warnHistory: [makeWarnHistoryItem({ userName, adminName: 'Jsiggy54', reason: 'Spamming', timeOf: '2026-10-11 12:00:00' })],
        }))),
        getWarnList: (_modName, userName, userClientid, requestId) => later(() => dispatch(server.Actions.warnListOptions({
          warnList: [makeWarnListItem({ userName, userClientid, warning: ['Spamming'] })], requestId,
        }))),
        reportResolve: () => undefined, // Never answered, so what it disables stays that way.
        reportList: (_unresolvedOnly, _limit, _offset, requestId) => later(() => dispatch(server.Actions.reportList({
          reports: [makeReport({ reportId: 7, reportedUserName: 'Jsiggy54' })], totalCount: 1, requestId,
        }))),
      },
      admin: { resetUserPassword: (userName, onReset) => later(() => onReset?.(userName, 'swordfish')) },
    };
    for (const scope of ['session', 'moderator', 'admin'] as const) {
      Object.defineProperty(client.request, scope, { configurable: true, value: { ...client.request[scope], ...answers[scope] } });
    }
  });
  return null;
}

function FailingDeckSaves() {
  const client = useWebClient();
  useState(() => {
    const deckUpdate: typeof client.request.session.deckUpdate = (_id, _xml, _path, _colors, onSettled) => {
      setTimeout(() => onSettled?.({ responseCode: 3 }), 100);
    };
    Object.defineProperty(client.request, 'session', { configurable: true, value: { ...client.request.session, deckUpdate } });
  });
  return null;
}

function ServerEvents() {
  const dispatch = useAppDispatch();
  const client = useWebClient();
  useState(() => {
    const { game: request } = client.request;
    const recorded = Object.fromEntries(Object.keys(request).map((name) => [name, (_gameId: number, ...args: unknown[]) => {
      layoutWindow.layoutHarness.gameCommands.push(name);
      layoutWindow.layoutHarness.gameCalls.push([name, ...args]);
    }]));
    Object.defineProperty(client.request, 'game', { value: { ...request, ...recorded } });
  });
  useEffect(() => {
    const { layoutHarness } = layoutWindow;
    const changeState = (data: Parameters<typeof create<typeof Event_GameStateChangedSchema>>[1]) =>
      dispatch(games.Actions.gameStateChanged({ gameId: 1, data: create(Event_GameStateChangedSchema, data) }));
    layoutHarness.startGame = () => changeState({ gameStarted: true, activePlayerId: 1, activePhase: 0 });
    layoutHarness.resync = (variant) => {
      const next = buildLayoutGame({ players, spectator });
      if (variant === 'largeHand') {
        const cards = Array.from({ length: 25 }, (_, i) => makeCard({ id: 2000 + i, name: 'Forest' }));
        const zones = next.players[1].zones;
        zones[ZoneName.HAND] = makeZoneEntry({ name: ZoneName.HAND, type: 2, cards, cardCount: cards.length });
        zones[ZoneName.GRAVE].cardCount = 10;
      } else if (variant) {
        next.players[1].properties.userInfo!.name = 'Alexandria';
        next.players[2].properties.userInfo!.name = 'DragonKnight';
        const zones = next.players[2].zones;
        zones[ZoneName.GRAVE].cardCount = 123;
        zones[ZoneName.EXILE].cardCount = 999;
        const library = zones[ZoneName.DECK];
        library.revealedCards = [makeCard({ id: 1, name: 'Previously seen' })];
        if (variant === 'revealed') {
          library.alwaysRevealTopCard = true;
          library.topRevealedCard = makeCard({ id: 0, name: 'Opt', providerId: 'abcd1111-aaaa-bbbb-cccc-111111111111' });
        }
      }
      dispatch(games.Actions.gamePlayersReplaced({ gameId: 1, players: next.players, order: game.seatOrder }));
    };
    layoutHarness.setTurn = (activePlayerId, activePhase) =>
      changeState({ gameStarted: true, activePlayerId, activePhase });
    layoutHarness.flipCard = (cardId, faceDown, zoneName = ZoneName.TABLE) => dispatch(games.Actions.cardFlipped({
      gameId: 1, playerId: 1, data: create(Event_FlipCardSchema, { zoneName, cardId, faceDown }),
    }));
    layoutHarness.discard = (fromZone, fromCardId) => dispatch(games.Actions.cardMovedBetweenZones({
      gameId: 1, fromPlayerId: 1, fromZone, fromCardId, toPlayerId: 1, toZone: ZoneName.GRAVE,
      card: makeCard({ id: fromCardId, name: 'Discarded' }),
    }));
    layoutHarness.say = (message) => dispatch(rooms.Actions.roomSayReceived({
      roomId: 1, message: { ...create(Event_RoomSaySchema, { name: 'arrival', message }), timeReceived: Date.now() },
    }));
    layoutHarness.acceptLastCommand = () => {
      const [name, params] = layoutHarness.gameCalls.at(-1)!;
      const changed = (properties: Parameters<typeof create<typeof ServerInfo_PlayerPropertiesSchema>>[1]) =>
        dispatch(games.Actions.playerPropertiesChanged({
          gameId: 1, playerId: 1, properties: create(ServerInfo_PlayerPropertiesSchema, { playerId: 1, ...properties }),
        }));
      if (name === 'readyStart') {
        changed({ readyStart: (params as { ready: boolean }).ready });
      } else if (name === 'deckSelect') {
        changed({ deckHash: 'accepted', sideboardLocked: true });
        dispatch(games.Actions.deckSelected({ gameId: 1, deckList: (params as { deck: string }).deck }));
      }
    };
    layoutHarness.privateMessage = (senderName, message) => dispatch(server.Actions.userMessage({
      timeReceived: Date.now(), messageData: create(Event_UserMessageSchema, { senderName, receiverName: self.name, message }),
    }));
    layoutHarness.reveal = () => dispatch(games.Actions.incomingRevealShown({
      gameId: 1, sourceOwnerId: 2, zoneName: ZoneName.HAND, grantWriteAccess: false, snapshotOnly: true,
      cards: [makeCard({ id: 1, name: 'Opt' }), makeCard({ id: 2, name: 'Duress' })],
    }));
    layoutHarness.showTopCards = (...names) => dispatch(games.Actions.zoneViewRevealed({
      gameId: 1, playerId: 1, zoneName: ZoneName.DECK, isReversed: false, cards: names.map((name, id) => makeCard({ id, name })),
    }));
    layoutHarness.awaitActivation = () => dispatch(server.Actions.accountAwaitingActivation({
      options: { host: 'localhost', port: '4748', userName: 'Alex' },
    }));
    layoutHarness.notice = (customTitle, customContent) => dispatch(server.Actions.notifyUser({
      notification: create(Event_NotifyUserSchema, { type: Event_NotifyUser_NotificationType.CUSTOM, customTitle, customContent }),
    }));
  }, [dispatch]);
  return null;
}

// The app's own entry makes the same choice, in boot.tsx.
createRoot(document.getElementById('root')!).render(window.location.hash === '#/card-preview-popup' ? <CardPreviewPopupPage /> : (
  <DatatriceProvider extensions={extensions} preloadedState={state} additionalMiddleware={[keepSession]}>
    <WebClientProvider config={CLIENT_CONFIG} options={CLIENT_OPTIONS}>
      <AppTheme>
        <Suspense fallback="loading">
          {(dashboard || replays) && <DashboardEndpoint />}
          {replays && <ReplayServer />}
          {deckSave && <FailingDeckSaves />}
          {answering && <AccountServer />}
          <ServerEvents />
          <AppShell />
        </Suspense>
      </AppTheme>
    </WebClientProvider>
  </DatatriceProvider>
));
