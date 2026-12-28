vi.mock('../../WebClient');
import { create } from '@bufbuild/protobuf';
import {
  Event_GameClosedSchema,
  Event_GameHostChangedSchema,
  Event_JoinSchema,
  Event_KickedSchema,
  Event_Leave_LeaveReason,
  Event_LeaveSchema,
  ServerInfo_PlayerPropertiesSchema,
} from '../../generated';
import { WebClient } from '../../WebClient';
import { gameClosed } from './gameClosed';
import { gameHostChanged } from './gameHostChanged';
import { joinGame } from './joinGame';
import { kicked } from './kicked';
import { leaveGame } from './leaveGame';

const meta = { gameId: 5, playerId: 2, context: null, secondsElapsed: 0, forcedByJudge: 0 };

describe('joinGame event', () => {
  it('delegates to WebClient.instance.response.game.playerJoined with gameId from meta', () => {
    const playerProperties = create(ServerInfo_PlayerPropertiesSchema, { playerId: 1 });
    const data = create(Event_JoinSchema, { playerProperties });
    joinGame(data, meta);
    expect(WebClient.instance.response.game.playerJoined).toHaveBeenCalledWith(5, playerProperties);
  });

  it('forwards undefined playerProperties when payload is missing the field', () => {
    const data = create(Event_JoinSchema);
    joinGame(data, meta);
    expect(WebClient.instance.response.game.playerJoined).toHaveBeenCalledWith(5, undefined);
  });
});

describe('leaveGame event', () => {
  it('delegates to WebClient.instance.response.game.playerLeft with gameId/playerId from meta', () => {
    const data = create(Event_LeaveSchema, { reason: Event_Leave_LeaveReason.USER_LEFT });
    leaveGame(data, meta);
    expect(WebClient.instance.response.game.playerLeft).toHaveBeenCalledWith(5, 2, 3);
  });

  it('defaults the reason to 1 when not provided', () => {
    const data = create(Event_LeaveSchema);
    data.reason = undefined;
    leaveGame(data, meta);
    expect(WebClient.instance.response.game.playerLeft).toHaveBeenCalledWith(5, 2, 1);
  });
});

describe('gameClosed event', () => {
  it('delegates to WebClient.instance.response.game.gameClosed with gameId', () => {
    gameClosed(create(Event_GameClosedSchema), meta);
    expect(WebClient.instance.response.game.gameClosed).toHaveBeenCalledWith(5);
  });
});

describe('gameHostChanged event', () => {
  it('delegates to WebClient.instance.response.game.gameHostChanged using meta.playerId as hostId', () => {
    gameHostChanged(create(Event_GameHostChangedSchema), meta);
    expect(WebClient.instance.response.game.gameHostChanged).toHaveBeenCalledWith(5, 2);
  });
});

describe('kicked event', () => {
  it('delegates to WebClient.instance.response.game.kicked with gameId', () => {
    kicked(create(Event_KickedSchema), meta);
    expect(WebClient.instance.response.game.kicked).toHaveBeenCalledWith(5);
  });

  it('still forwards when gameId in meta is zero (malformed but tolerated)', () => {
    const badMeta = { ...meta, gameId: 0 };
    kicked(create(Event_KickedSchema), badMeta);
    expect(WebClient.instance.response.game.kicked).toHaveBeenCalledWith(0);
  });
});
