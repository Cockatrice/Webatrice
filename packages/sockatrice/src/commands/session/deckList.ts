import { create } from '@bufbuild/protobuf';
import { WebClient } from '../../WebClient';

import { Command_DeckList_ext, Command_DeckListSchema, Response_DeckList_ext, Response_ResponseCode } from '../../generated';

export function deckList(): void {
  WebClient.instance.protobuf.sendSessionCommand(Command_DeckList_ext, create(Command_DeckListSchema), {
    responseExt: Response_DeckList_ext,
    onSuccess: (response) => {
      if (response?.root) {
        WebClient.instance.response.session.updateServerDecks(response);
      } else {
        // An empty library still has a root. The command timer is already cleared on RespOk.
        WebClient.instance.response.session.deckListFailed?.(Response_ResponseCode.RespInternalError, undefined);
      }
    },
    onError: (responseCode, _raw, failure) => {
      WebClient.instance.response.session.deckListFailed?.(responseCode, failure);
    },
  });
}
