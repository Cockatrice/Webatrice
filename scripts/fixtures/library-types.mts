// Exact types that depend on how the compiler writes our declarations. The test
// compiles this file with declarations on, so the exports below also prove that
// another library can re-export inferred types built from our private helpers.
import { SOCKATRICE_FEATURES, ZoneName, type ZoneNameValue } from '@cockatrice/sockatrice';
import type { Event_MoveCard, ServerInfo_Report } from '@cockatrice/sockatrice/generated';
import {
  ReportStatus, games, server,
  type PrivateChatNotice, type PrivateConversationEntry, type ServerState, type ServerStateReports,
} from '@cockatrice/datatrice';

type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type State = { server: ServerState };
type Selectors = typeof server.Selectors;
type ReportsById = (state: State) => { [reportId: number]: ServerInfo_Report };

const same = <_T extends true>() => {};
same<Same<typeof server.selectSessionEpoch, (state: State) => number>>();
same<Same<Selectors['selectSessionEpoch'], (state: State) => number>>();
same<Same<Selectors['getPrivateConversation']['dependencies'][1], (state: State, userName: string) => PrivateChatNotice[]>>();
same<Same<ReturnType<Selectors['getPrivateConversation']>, PrivateConversationEntry[]>>();
same<Same<Parameters<Selectors['getPrivateConversation']['resultFunc']>[1], PrivateChatNotice[]>>();
same<Same<Selectors['getMyReports']['dependencies'][1], ReportsById>>();
same<Same<Selectors['getReportQueue']['dependencies'][1], ReportsById>>();
same<Same<Selectors['getReportQueueStatusCounts']['dependencies'][0]['dependencies'][1], ReportsById>>();
same<Same<ReturnType<Selectors['getReportQueue']>, ServerInfo_Report[]>>();
same<Same<ReturnType<Selectors['getReportStats']>, ServerStateReports['stats']>>();
same<Same<Extract<keyof typeof server, 'getPrivateChatNotices' | 'selectById' | 'reportSelectors'>, never>>();

same<Same<ZoneNameValue, 'table' | 'grave' | 'rfg' | 'hand' | 'deck' | 'sb' | 'stack'>>();
same<Same<typeof ZoneName.EXILE, 'rfg'>>();
same<Same<Extract<(typeof SOCKATRICE_FEATURES)[number], 'websocket'>, 'websocket'>>();
same<Same<string extends (typeof SOCKATRICE_FEATURES)[number] ? true : false, false>>();
same<Same<Parameters<typeof games.Actions.cardMoved>[0], {
  gameId: number; playerId: number; data: Event_MoveCard; isUndoDraw?: boolean;
}>>();

export const sessionEpoch = server.selectSessionEpoch;
export const noticesInput = server.Selectors.getPrivateConversation.dependencies[1];
export const reportQueue = server.Selectors.getReportQueue;
export const reportInputs = server.Selectors.getReportQueue.dependencies;
export const cardMoved = games.Actions.cardMoved;
export { ReportStatus, ZoneName };
