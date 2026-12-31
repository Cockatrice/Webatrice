// Exact types that depend on how the compiler writes our declarations. The test
// compiles this file with declarations on, so the exports below also prove that
// another library can re-export inferred types built from our private helpers.
import { SOCKATRICE_FEATURES, ZoneName, type ZoneNameValue } from '@cockatrice/sockatrice';
import type {
  AdminCommandName, CommandFailure, LocalLoginFailure, LoginSuccessContext, ModeratorCommandName, PendingActivationContext,
  StatusEnum, WebsocketTypes,
} from '@cockatrice/sockatrice/types';
import type { Event_MoveCard, ServerInfo_Report } from '@cockatrice/sockatrice/generated';
import {
  ReportStatus, games, rooms, server,
  type EventTime, type JoinedGames, type JoinedRooms, type PrivateChatNotice, type PrivateConversationEntry,
  type PrivateMessage, type RoomsStateMessages, type RoomsStateRooms, type RoomsStateSortGamesBy, type RoomsStateSortUsersBy,
  type ServerLatency, type ServerState, type ServerStateReports, type ServerStateSortUsersBy,
} from '@cockatrice/datatrice';

type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type State = { server: ServerState };
type Selectors = typeof server.Selectors;
type RoomSelectors = typeof rooms.Selectors;
type Payload<A extends (...args: never[]) => { payload: unknown }> = ReturnType<A>['payload'];
type ReportsById = (state: State) => { [reportId: number]: ServerInfo_Report };

const same = <_T extends true>() => {};
same<Same<typeof server.selectSessionEpoch, (state: State) => number>>();
same<Same<Selectors['selectSessionEpoch'], (state: State) => number>>();
same<Same<Selectors['getPrivateConversation']['dependencies'][1], (state: State, userName: string) => PrivateChatNotice[]>>();
same<Same<ReturnType<Selectors['getPrivateConversation']>, PrivateConversationEntry[]>>();
same<Same<Parameters<Selectors['getPrivateConversation']['resultFunc']>[1], PrivateChatNotice[]>>();
same<Same<Selectors['getPrivateConversation']['dependencies'][0], (state: State, userName: string) => PrivateMessage[]>>();
same<Same<ReturnType<Selectors['getState']>, StatusEnum>>();
same<Same<StatusEnum, WebsocketTypes.StatusEnum>>();
same<Same<ReturnType<Selectors['getLoginLocalFailure']>, LocalLoginFailure | null>>();
same<Same<LocalLoginFailure, WebsocketTypes.LocalLoginFailure>>();
same<Same<ReturnType<Selectors['getLatency']>, ServerLatency>>();
same<Same<ReturnType<Selectors['getSortUsersBy']>, ServerStateSortUsersBy>>();
same<Same<Selectors['getMyReports']['dependencies'][1], ReportsById>>();
same<Same<Selectors['getReportQueue']['dependencies'][1], ReportsById>>();
same<Same<Selectors['getReportQueueStatusCounts']['dependencies'][0]['dependencies'][1], ReportsById>>();
same<Same<ReturnType<Selectors['getReportQueue']>, ServerInfo_Report[]>>();
same<Same<ReturnType<Selectors['getReportStats']>, ServerStateReports['stats']>>();
same<Same<Extract<keyof typeof server, 'getPrivateChatNotices' | 'selectById' | 'reportSelectors'>, never>>();

same<Same<ReturnType<RoomSelectors['getRooms']>, RoomsStateRooms>>();
same<Same<ReturnType<RoomSelectors['getJoinedRoomIds']>, JoinedRooms>>();
same<Same<ReturnType<RoomSelectors['getJoinedGameIds']>, JoinedGames>>();
same<Same<ReturnType<RoomSelectors['getMessages']>, RoomsStateMessages>>();
same<Same<ReturnType<RoomSelectors['getSortGamesBy']>, RoomsStateSortGamesBy>>();
same<Same<ReturnType<RoomSelectors['getSortUsersBy']>, RoomsStateSortUsersBy>>();

same<Same<Payload<typeof server.Actions.accountAwaitingActivation>['options'], PendingActivationContext>>();
same<Same<Payload<typeof server.Actions.loginSuccessful>['options'], Omit<LoginSuccessContext, 'hashedPassword'>>>();
same<Same<NonNullable<Payload<typeof server.Actions.accountActivationFailed>>['failure'], CommandFailure>>();
same<Same<Payload<typeof server.Actions.adminCommandFailed>['command'], AdminCommandName>>();
same<Same<Payload<typeof server.Actions.moderatorCommandFailed>['command'], ModeratorCommandName>>();
same<Same<Payload<typeof games.Actions.gameClosed>, { gameId: number } & EventTime>>();

same<Same<ZoneNameValue, 'table' | 'grave' | 'rfg' | 'hand' | 'deck' | 'sb' | 'stack'>>();
same<Same<typeof ZoneName.EXILE, 'rfg'>>();
same<Same<Extract<(typeof SOCKATRICE_FEATURES)[number], 'websocket'>, 'websocket'>>();
same<Same<string extends (typeof SOCKATRICE_FEATURES)[number] ? true : false, false>>();
same<Same<Parameters<typeof games.Actions.cardMoved>[0], {
  gameId: number; playerId: number; data: Event_MoveCard; isUndoDraw?: boolean;
}>>();

export const sessionEpoch = server.selectSessionEpoch;
export const selectors = server.Selectors;
export const roomSelectors = rooms.Selectors;
export const gameSelectors = games.Selectors;
export const serverActions = server.Actions;
export const roomActions = rooms.Actions;
export const gameActions = games.Actions;
export const conversation = server.Selectors.getPrivateConversation;
export const conversationInputs = conversation.dependencies;
export const noticesInput = server.Selectors.getPrivateConversation.dependencies[1];
export const reportQueue = server.Selectors.getReportQueue;
export const reportInputs = server.Selectors.getReportQueue.dependencies;
export const cardMoved = games.Actions.cardMoved;
export { ReportStatus, ZoneName };
