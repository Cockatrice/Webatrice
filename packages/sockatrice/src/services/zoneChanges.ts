import { getExtension, hasExtension, isFieldSet } from '@bufbuild/protobuf';

import {
  Command_Concede_ext,
  Command_CreateToken_ext,
  Command_DrawCards_ext,
  Command_Judge_ext,
  Command_MoveCard_ext,
  Command_MoveCardSchema,
  Command_Mulligan_ext,
  Command_Shuffle_ext,
  Command_Unconcede_ext,
  Command_UndoDraw_ext,
  type GameCommand,
} from '../generated';
import { ZoneName } from '../zoneNames';

// Bare commands act as the local player. Only the game client knows that
// seat's id. A round reset affects all of the actor's zones.
export interface ZoneChange {
  playerId?: number;
  zoneName?: string;
}

// Keep just the zone addresses, never the cards or the command payload.
export function zoneChanges(commands: readonly GameCommand[], actor?: number): ZoneChange[] {
  const changes: ZoneChange[] = [];
  for (const command of commands) {
    if (hasExtension(command, Command_Judge_ext)) {
      const judge = getExtension(command, Command_Judge_ext);
      changes.push(...zoneChanges(judge.gameCommand, judge.targetId));
    } else if (hasExtension(command, Command_MoveCard_ext)) {
      const move = getExtension(command, Command_MoveCard_ext);
      const explicit = isFieldSet(move, Command_MoveCardSchema.field.startPlayerId);
      changes.push(
        { playerId: explicit ? move.startPlayerId : actor, zoneName: move.startZone },
        { playerId: move.targetPlayerId, zoneName: move.targetZone },
      );
    } else if (hasExtension(command, Command_Shuffle_ext)) {
      const shuffle = getExtension(command, Command_Shuffle_ext);
      changes.push({ playerId: actor, zoneName: shuffle.zoneName || ZoneName.DECK });
    } else if (hasExtension(command, Command_DrawCards_ext) || hasExtension(command, Command_UndoDraw_ext)
      || hasExtension(command, Command_Mulligan_ext)) {
      changes.push({ playerId: actor, zoneName: ZoneName.DECK }, { playerId: actor, zoneName: ZoneName.HAND });
    } else if (hasExtension(command, Command_CreateToken_ext)) {
      const token = getExtension(command, Command_CreateToken_ext);
      changes.push({ playerId: actor, zoneName: token.zone });
      if (token.targetZone) {
        changes.push({ playerId: actor, zoneName: token.targetZone });
      }
    } else if (hasExtension(command, Command_Concede_ext) || hasExtension(command, Command_Unconcede_ext)) {
      changes.push({ playerId: actor });
    }
  }
  return changes;
}
