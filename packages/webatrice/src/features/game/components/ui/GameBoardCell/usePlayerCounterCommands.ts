import { useMemo } from 'react';
import { useStore } from 'react-redux';
import { create } from '@bufbuild/protobuf';

import { games } from '@cockatrice/datatrice';
import { useWebClient } from '@cockatrice/datatrice/react';
import { ZoneName } from '@cockatrice/sockatrice';
import { Command_IncCounter_ext, Command_IncCounterSchema, Event_SetCounterSchema } from '@cockatrice/sockatrice/generated';
import { useAppDispatch, type RootState } from '@app/store';

import { computeCanAct } from '../../../hooks/useGameAccess';
import { useJudgeTarget } from '../../../hooks/useJudgeTarget';
import { useGameId } from '../GameIdContext';
import type { PlayerCounterCommands } from '../PlayerBoard/playerBoard.types';
import { isLifeCounter } from './usePlayerSeatViewModel';

export function usePlayerCounterCommands(playerId: number): PlayerCounterCommands | undefined {
  const gameId = useGameId();
  const judgeTarget = useJudgeTarget(gameId);
  const webClient = useWebClient();
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();

  return useMemo(() => {
    if (gameId == null) {
      return undefined;
    }
    const game = webClient.request.game;
    const changeCounter = (targetId: number, counterId: number, change: (value: number) => number) => {
      const count = store.getState().games.games[gameId]?.players[targetId]?.counters[counterId]?.count ?? 0;
      return games.beginOptimisticValue(
        games.counterOpKey(gameId, targetId, counterId), count, change,
        value => dispatch(games.Actions.counterValueUpdated({
          gameId, playerId: targetId, data: create(Event_SetCounterSchema, { counterId, value }),
        })),
      );
    };
    const increment = (counterId: number, delta: number, targetId = playerId) => {
      const token = changeCounter(targetId, counterId, value => value + delta);
      game.incCounter(gameId, { counterId, delta }, {
        onSuccess: () => games.rollbackOptimistic(token),
        onError: (code) => {
          console.warn(`incCounter rejected (${code}); rolling back counter ${counterId}`);
          games.rollbackOptimistic(token);
        },
      });
    };

    return {
      increment,
      reduceLifeByPower: (power, owner) => {
        const entry = games.Selectors.getGame(store.getState(), gameId);
        if (!entry || !computeCanAct(entry) || (entry.judge && owner === null)) {
          return;
        }
        // Desktop takes the counter id from the card owner, but a bare IncCounter acts on the sender.
        const ownerPlayerId = owner ?? playerId;
        const life = Object.values(entry.players[ownerPlayerId]?.counters ?? {}).find(isLifeCounter);
        if (!life) {
          return;
        }
        const judgeTargetId = judgeTarget(ownerPlayerId);
        if (judgeTargetId == null) {
          increment(life.id, -power, entry.localPlayerId);
        } else {
          // cmdJudge can succeed even when the inner command fails. Wait for the owner's counter event.
          game.sendGameCommands(gameId, [{
            ext: Command_IncCounter_ext, value: create(Command_IncCounterSchema, { counterId: life.id, delta: -power }), judgeTargetId,
          }]);
        }
      },
      set: (counterId, value) => {
        const token = changeCounter(playerId, counterId, () => value);
        game.setCounter(gameId, { counterId, value }, {
          onSuccess: () => games.rollbackOptimistic(token),
          onError: (code) => {
            console.warn(`setCounter rejected (${code}); rolling back counter ${counterId}`);
            games.rollbackOptimistic(token);
          },
        });
      },
      setCardCounters: (entries) => {
        if (entries.length === 0) {
          return;
        }
        game.bulkSetCardCounterEntries(
          gameId,
          entries.map((e) => ({
            ownerPlayerId: playerId,
            zone: ZoneName.TABLE,
            cardId: e.cardId,
            counterId: e.counterId,
            counterValue: e.value,
          })),
        );
      },
      flipCoin: () => {
        game.rollDie(gameId, { sides: 2, count: 1 });
      },
    };
  }, [gameId, webClient, dispatch, store, playerId, judgeTarget]);
}
