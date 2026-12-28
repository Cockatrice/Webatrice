import { create } from '@bufbuild/protobuf';
import {
  Command_Activate_ext,
  Command_ActivateSchema,
  Response_ResponseCode,
  type ActivateParams,
} from '../../generated';

import { CommandFailure } from '../../services/command-options';
import { StatusEnum } from '../../types/StatusEnum';
import { WebClient } from '../../WebClient';
import type { ConnectTarget } from '../../types/WebClientConfig';
import { disconnect, login, loginWithFreshSalt, updateStatus } from './';

export function activate(options: ConnectTarget & ActivateParams, password?: string, hashedPassword?: string): void {
  const { userName, token } = options;

  WebClient.instance.protobuf.sendSessionCommand(Command_Activate_ext, create(Command_ActivateSchema, {
    ...WebClient.instance.clientConfig,
    userName,
    token,
  }), {
    onResponseCode: {
      [Response_ResponseCode.RespActivationAccepted]: () => {
        WebClient.instance.response.session.accountActivationSuccess();
        if (!password && !hashedPassword) {
          // A caller can withhold a password when activation needs a fresh connection.
          updateStatus(StatusEnum.DISCONNECTED, null);
          disconnect();
          return;
        }
        const logIn = WebClient.instance.serverSupportsChallengeResponse ? loginWithFreshSalt : login;
        logIn({
          host: options.host,
          port: options.port,
          userName: options.userName,
          hashedPassword,
        }, password);
      },
    },
    onError: (_responseCode, _raw, failure) => {
      if (failure !== CommandFailure.Disconnected) {
        updateStatus(StatusEnum.DISCONNECTED, 'Account Activation Failed');
        disconnect();
      }
      WebClient.instance.response.session.accountActivationFailed(failure);
    },
  });
}
