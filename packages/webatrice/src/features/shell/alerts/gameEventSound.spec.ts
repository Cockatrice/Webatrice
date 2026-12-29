import { create } from '@bufbuild/protobuf';
import type { PayloadAction } from '@reduxjs/toolkit';
import { ZoneName } from '@cockatrice/sockatrice';
import {
  CardAttribute,
  Event_CreateArrowSchema,
  Event_DrawCardsSchema,
  Event_Leave_LeaveReason,
  Event_MoveCardSchema,
  Event_RollDieSchema,
  Event_SetCardAttrSchema,
  Event_SetCounterSchema,
  Event_ShuffleSchema,
  type ServerInfo_PlayerProperties,
} from '@cockatrice/sockatrice/generated';
import { games, rooms } from '@cockatrice/datatrice';
import {
  makeArrow,
  makeCounter,
  makeGameEntry,
  makeMessage,
  makePlayerEntry,
  makePlayerProperties,
  makeState,
} from '@cockatrice/datatrice/testing';

import { gameEventSound, isGameAttentionEvent } from './gameEventSound';

const T = games.Types;
const actor = { gameId: 1, playerId: 1 };

const players = {
  1: makePlayerEntry({
    properties: makePlayerProperties({ playerId: 1 }),
    counters: {
      7: makeCounter({ id: 7, name: 'life', count: 20 }),
      8: makeCounter({ id: 8, name: 'poison', count: 0 }),
    },
  }),
  2: makePlayerEntry({ properties: makePlayerProperties({ playerId: 2, spectator: true }) }),
  3: makePlayerEntry({ properties: makePlayerProperties({ playerId: 3 }) }),
  4: makePlayerEntry({ properties: makePlayerProperties({ playerId: 4, judge: true }) }),
};
const seated = makeState({ games: { 1: makeGameEntry({ players }) } });

const sound = (action: PayloadAction<unknown>, before = seated) =>
  gameEventSound(action, before, games.gamesReducer(before, action));

describe('gameEventSound', () => {
  it('plays the phase sound for known phases only', () => {
    const phaseSound = (phase: number) => sound(games.Actions.activePhaseSet({ gameId: 1, phase }));
    expect(phaseSound(0)).toBe('untap_step');
    expect(phaseSound(5)).toBe('attack_step');
    expect(phaseSound(42)).toBeNull();
  });

  it('plays draw, shuffle and dice sounds', () => {
    const draw = create(Event_DrawCardsSchema, { number: 1 });
    const shuffle = create(Event_ShuffleSchema, { zoneName: ZoneName.DECK });
    const roll = create(Event_RollDieSchema, { sides: 6, value: 4 });
    expect(sound(games.Actions.cardsDrawn({ ...actor, data: draw }))).toBe('draw_card');
    expect(sound(games.Actions.zoneShuffled({ ...actor, data: shuffle }))).toBe('shuffle');
    expect(sound(games.Actions.dieRolled({ ...actor, data: roll }))).toBe('roll_dice');
  });

  it('plays a card onto the battlefield or stack, but not a move within your battlefield', () => {
    const move = (startZone: string, targetZone: string) =>
      sound(games.Actions.cardMoved({
        ...actor,
        data: create(Event_MoveCardSchema, { startZone, targetZone, startPlayerId: 1, targetPlayerId: 1 }),
      }));

    expect(move(ZoneName.HAND, ZoneName.TABLE)).toBe('play_card');
    expect(move(ZoneName.HAND, ZoneName.STACK)).toBe('play_card');
    expect(move(ZoneName.TABLE, ZoneName.TABLE)).toBeNull();
    expect(move(ZoneName.TABLE, '')).toBeNull();
    expect(move(ZoneName.HAND, ZoneName.GRAVE)).toBeNull();
  });

  it.each([ZoneName.TABLE, ''])('plays a change of control for the recipient and judge with target zone "%s"', targetZone => {
    const data = create(Event_MoveCardSchema, { startZone: ZoneName.TABLE, targetZone, startPlayerId: 1, targetPlayerId: 3 });
    const transfer = (playerId: number) => sound(games.Actions.cardMoved({ gameId: 1, playerId, data }));
    expect(transfer(1)).toBeNull();
    expect(transfer(3)).toBe('play_card');
    expect(transfer(4)).toBe('play_card');
  });

  it('plays tap and untap for the tapped attribute only', () => {
    const change = (attribute: CardAttribute, attrValue: string) => sound(games.Actions.cardAttrChanged({
      ...actor,
      data: create(Event_SetCardAttrSchema, { attribute, attrValue }),
    }));
    expect(change(CardAttribute.AttrTapped, '1')).toBe('tap_card');
    expect(change(CardAttribute.AttrTapped, '0')).toBe('untap_card');
    expect(change(CardAttribute.AttrAttacking, '1')).toBeNull();
  });

  it('plays the life sound only for the life counter', () => {
    const set = (counterId: number, value: number) =>
      sound(games.Actions.counterSet({ ...actor, data: create(Event_SetCounterSchema, { counterId, value }) }));
    expect(set(7, 18)).toBe('life_change');
    expect(set(8, 1)).toBeNull();
  });

  it('tells players from spectators joining and leaving', () => {
    const join = (playerId: number, spectator: boolean) =>
      sound(games.Actions.playerJoined({ gameId: 1, playerProperties: makePlayerProperties({ playerId, spectator }) }));
    const leave = (playerId: number) => sound(games.Actions.playerLeft({
      gameId: 1, playerId, reason: Event_Leave_LeaveReason.USER_LEFT, timeReceived: 0,
    }));

    expect(join(5, false)).toBe('player_join');
    expect(join(5, true)).toBe('spectator_join');
    expect(join(1, false)).toBeNull();

    expect(leave(1)).toBe('player_leave');
    expect(leave(2)).toBe('spectator_leave');
    expect(leave(9)).toBeNull();
  });

  describe('player property updates', () => {
    const update = (previous: ServerInfo_PlayerProperties, properties: ServerInfo_PlayerProperties) => {
      const player = makePlayerEntry({ properties: previous });
      const before = makeState({ games: { 1: makeGameEntry({ players: { 1: player } }) } });
      return sound(games.Actions.playerPropertiesUpdated({ ...actor, properties }), before);
    };

    it('plays the concede sound on conceding and unconceding', () => {
      const playing = makePlayerProperties({ conceded: false });
      const conceded = makePlayerProperties({ conceded: true });
      expect(update(playing, conceded)).toBe('player_concede');
      expect(update(conceded, playing)).toBe('player_concede');
    });

    it('plays disconnect and reconnect when the ping crosses -1, and nothing for a ping tick', () => {
      const ping = (pingSeconds: number) => makePlayerProperties({ pingSeconds });
      expect(update(ping(3), ping(-1))).toBe('player_disconnect');
      expect(update(ping(-1), ping(0))).toBe('player_reconnect');
      expect(update(ping(3), ping(4))).toBeNull();
    });
  });

  it('is silent for anything else', () => {
    const data = create(Event_CreateArrowSchema, { arrowInfo: makeArrow() });
    expect(sound(games.Actions.arrowCreated({ ...actor, data }))).toBeNull();
    expect(sound(rooms.Actions.addMessage({ roomId: 1, message: makeMessage() }))).toBeNull();
    expect(sound({ type: 'games/unknown', payload: null })).toBeNull();
    expect(gameEventSound({ type: null, payload: null }, seated, seated)).toBeNull();
  });
});

describe('isGameAttentionEvent', () => {
  it('covers game-changing events but not property ticks or local bookkeeping', () => {
    expect(isGameAttentionEvent(T.CARD_MOVED)).toBe(true);
    expect(isGameAttentionEvent(T.ACTIVE_PLAYER_SET)).toBe(true);
    expect(isGameAttentionEvent(T.PLAYER_PROPERTIES_CHANGED)).toBe(false);
    expect(isGameAttentionEvent(T.GAME_JOINED)).toBe(false);
    expect(isGameAttentionEvent(null)).toBe(false);
  });
});
