import type { Event_ServerIdentification } from '../../generated';
import { WebClient } from '../../WebClient';
import { StatusEnum } from '../../types/StatusEnum';
import { consumePendingOptions } from '../../utils/connectionState';
import { WebSocketConnectReason } from '../../types/ConnectOptions';
import { generateSalt, generatePasswordVerifier, hashPassword, passwordSaltSupported } from '../../utils';
import { loginWithoutChallenge, loginWithPasswordSalt } from '../../commands/session/loginWithChallenge';
import { prepareAuthentication } from '../../commands/session/prepareAuthentication';
import * as SessionCommands from '../../commands/session';
import { CommandFailure } from '../../types/CommandFailure';

function onSaltFailure(settle: (failure?: CommandFailure, responseCode?: number) => void) {
  return (failure?: CommandFailure, responseCode?: number) => {
    settle(failure, responseCode);
    if (failure !== CommandFailure.Disconnected) {
      SessionCommands.disconnect();
    }
  };
}

export async function serverIdentification(info: Event_ServerIdentification): Promise<void> {
  const { serverName, serverVersion, protocolVersion, serverOptions } = info;
  const response = WebClient.instance.response;

  if (protocolVersion !== WebClient.instance.protocolVersion) {
    SessionCommands.updateStatus(StatusEnum.DISCONNECTED, `Protocol version mismatch: ${protocolVersion}`);
    response.session.connectionFailed();
    SessionCommands.disconnect();
    return;
  }

  const serverSupportsPasswordHash = passwordSaltSupported(serverOptions);
  WebClient.instance.serverSupportsPasswordHash = serverSupportsPasswordHash;
  WebClient.instance.serverSupportsChallengeResponse = info.supportsChallengeResponse;
  const options = consumePendingOptions();

  const target = WebClient.instance.socket?.target;
  if (!options || (target && (options.host !== target.host || options.port !== target.port))) {
    SessionCommands.updateStatus(StatusEnum.DISCONNECTED, 'Connection lost — please log in again');
    response.session.connectionFailed();
    SessionCommands.disconnect();
    return;
  }

  response.session.updateInfo(serverName, serverVersion, serverSupportsPasswordHash);

  switch (options.reason) {
    case WebSocketConnectReason.LOGIN: {
      const { password, ...rest } = options;
      SessionCommands.updateStatus(StatusEnum.LOGGING_IN, 'Logging In...');
      if (serverSupportsPasswordHash || info.supportsChallengeResponse) {
        SessionCommands.requestPasswordSalt(rest,
          {
            onResponse: (response) => {
              void loginWithPasswordSalt(rest, password, response);
            },
          },
          onSaltFailure((_failure, responseCode) => {
            response.session.loginFailed(responseCode === undefined ? undefined : { responseCode });
          }),
        );
      } else {
        loginWithoutChallenge(rest, password);
      }
      break;
    }
    case WebSocketConnectReason.REGISTER: {
      const { password, ...rest } = options;
      if (info.supportsChallengeResponse || serverSupportsPasswordHash) {
        await prepareAuthentication(
          (signal) => info.supportsChallengeResponse ? generatePasswordVerifier(password, signal) : hashPassword(generateSalt(), password),
          () => response.session.registrationFailed('The connection to the server has been lost.'),
          () => {
            response.session.registrationFailed('Unable to prepare the password verifier. Please try again.');
            SessionCommands.updateStatus(StatusEnum.DISCONNECTED, 'Registration failed');
            SessionCommands.disconnect();
          },
          (hashedPassword) => SessionCommands.register({ ...rest, hashedPassword }, password),
        );
      } else {
        SessionCommands.register(rest, password);
      }
      break;
    }
    case WebSocketConnectReason.ACTIVATE_ACCOUNT: {
      const { password, ...rest } = options;
      if (info.supportsChallengeResponse) {
        SessionCommands.activate(rest, password);
      } else if (serverSupportsPasswordHash) {
        SessionCommands.requestPasswordSalt(rest,
          (salt) => {
            if (!salt || salt.length > 88 || !password) {
              SessionCommands.activate(rest);
              return;
            }
            return prepareAuthentication(
              () => hashPassword(salt, password),
              () => response.session.accountActivationFailed(CommandFailure.Disconnected),
              () => {
                response.session.accountActivationFailed(CommandFailure.NotSent);
                SessionCommands.disconnect();
              },
              (hashedPassword) => SessionCommands.activate(rest, undefined, hashedPassword),
            );
          },
          onSaltFailure((failure) => response.session.accountActivationFailed(failure)),
        );
      } else {
        SessionCommands.activate(rest, password);
      }
      break;
    }
    case WebSocketConnectReason.PASSWORD_RESET_REQUEST:
      SessionCommands.forgotPasswordRequest(options);
      break;
    case WebSocketConnectReason.PASSWORD_RESET_CHALLENGE:
      SessionCommands.forgotPasswordChallenge(options);
      break;
    case WebSocketConnectReason.PASSWORD_RESET: {
      const { newPassword, ...rest } = options;
      const resetFailed = () => response.session.resetPasswordFailed();
      const resetError = () => {
        resetFailed();
        SessionCommands.updateStatus(StatusEnum.DISCONNECTED, 'Unable to prepare the password. Please try again.');
        SessionCommands.disconnect();
      };
      const reset = (hashedNewPassword: string) => SessionCommands.forgotPasswordReset({ ...rest, hashedNewPassword });
      if (info.supportsChallengeResponse) {
        await prepareAuthentication((signal) => generatePasswordVerifier(newPassword, signal), resetFailed, resetError, reset);
      } else if (serverSupportsPasswordHash) {
        SessionCommands.requestPasswordSalt(rest,
          (salt) => {
            if (!salt || salt.length > 88) {
              resetError();
              return;
            }
            return prepareAuthentication(() => hashPassword(salt, newPassword), resetFailed, resetError, reset);
          },
          onSaltFailure(resetFailed),
        );
      } else {
        SessionCommands.forgotPasswordReset(rest, newPassword);
      }
      break;
    }
    default: {
      SessionCommands.updateStatus(StatusEnum.DISCONNECTED, `Unknown Connection Reason: ${(options as { reason: number }).reason}`);
      SessionCommands.disconnect();
      break;
    }
  }
}
