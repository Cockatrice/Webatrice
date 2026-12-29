import { ZoneName } from '@cockatrice/sockatrice';
import { CardAttribute } from '@cockatrice/sockatrice/generated';
import { games, type GamesState } from '@cockatrice/datatrice';

import { PHASE_SOUNDS, type SoundName } from '@app/services';

export interface ObservedAction {
  type: string | null;
  payload: unknown;
}

const T = games.Types;

const DISCONNECTED_PING = -1;

export function gameEventSound(action: ObservedAction, before: GamesState, after: GamesState): SoundName | null {
  if (games.Actions.activePhaseSet.match(action)) {
    return PHASE_SOUNDS[action.payload.phase] ?? null;
  }
  if (games.Actions.cardsDrawn.match(action)) {
    return 'draw_card';
  }
  if (games.Actions.cardMoved.match(action)) {
    return moveSound(action.payload);
  }
  if (games.Actions.cardAttrChanged.match(action)) {
    const { attribute, attrValue } = action.payload.data;
    if (attribute !== CardAttribute.AttrTapped) {
      return null;
    }
    return attrValue === '1' ? 'tap_card' : 'untap_card';
  }
  if (games.Actions.zoneShuffled.match(action)) {
    return 'shuffle';
  }
  if (games.Actions.dieRolled.match(action)) {
    return 'roll_dice';
  }
  if (games.Actions.counterSet.match(action)) {
    const { gameId, playerId, data } = action.payload;
    const counter = before.games[gameId]?.players[playerId]?.counters[data.counterId];
    return counter?.name === 'life' ? 'life_change' : null;
  }
  if (games.Actions.playerJoined.match(action)) {
    const { gameId, playerProperties } = action.payload;
    if (before.games[gameId]?.players[playerProperties.playerId]) {
      return null;
    }
    return playerProperties.spectator ? 'spectator_join' : 'player_join';
  }
  if (games.Actions.playerLeft.match(action)) {
    const { gameId, playerId } = action.payload;
    const leaver = before.games[gameId]?.players[playerId];
    if (!leaver) {
      return null;
    }
    return leaver.properties.spectator ? 'spectator_leave' : 'player_leave';
  }
  if (games.Actions.playerPropertiesUpdated.match(action)) {
    return propertiesSound(action.payload, before, after);
  }
  return null;
}

function moveSound(payload: ReturnType<typeof games.Actions.cardMoved>['payload']): SoundName | null {
  const { startPlayerId, startZone, targetPlayerId, targetZone } = payload.data;
  const target = targetZone || startZone;
  const ownerChanged = targetPlayerId >= 0 && startPlayerId >= 0 && targetPlayerId !== startPlayerId;
  if (ownerChanged && startPlayerId === payload.playerId) {
    return null;
  }
  if (target === ZoneName.TABLE) {
    return startZone === ZoneName.TABLE && !ownerChanged ? null : 'play_card';
  }
  return target === ZoneName.STACK ? 'play_card' : null;
}

function propertiesSound(
  payload: ReturnType<typeof games.Actions.playerPropertiesUpdated>['payload'],
  before: GamesState,
  after: GamesState,
): SoundName | null {
  const { gameId, playerId } = payload;
  const was = before.games[gameId]?.players[playerId]?.properties;
  const now = after.games[gameId]?.players[playerId]?.properties;
  if (was && now && Boolean(was.conceded) !== Boolean(now.conceded)) {
    return 'player_concede';
  }
  const pingBefore = before.pings[gameId]?.[playerId];
  const pingAfter = after.pings[gameId]?.[playerId];
  if (pingBefore == null || pingAfter == null || pingBefore === pingAfter) {
    return null;
  }
  if (pingAfter === DISCONNECTED_PING) {
    return 'player_disconnect';
  }
  return pingBefore === DISCONNECTED_PING ? 'player_reconnect' : null;
}

const ATTENTION_EVENTS: ReadonlySet<string> = new Set([
  T.GAME_STATE_CHANGED, T.GAME_CLOSED, T.KICKED, T.PLAYER_JOINED, T.PLAYER_LEFT,
  T.CARD_MOVED, T.CARD_FLIPPED, T.CARD_DESTROYED, T.CARD_ATTACHED, T.TOKEN_CREATED, T.CARD_ATTR_CHANGED,
  T.CARD_COUNTER_CHANGED, T.ARROW_CREATED, T.ARROW_DELETED, T.COUNTER_CREATED, T.COUNTER_SET, T.COUNTER_DELETED,
  T.CARDS_DRAWN, T.CARDS_REVEALED, T.ZONE_SHUFFLED, T.DIE_ROLLED, T.ACTIVE_PLAYER_SET, T.ACTIVE_PHASE_SET,
  T.TURN_REVERSED, T.ZONE_DUMPED, T.ZONE_PROPERTIES_CHANGED, T.GAME_SAY,
]);

export const isGameAttentionEvent = (type: string | null): boolean => type != null && ATTENTION_EVENTS.has(type);
