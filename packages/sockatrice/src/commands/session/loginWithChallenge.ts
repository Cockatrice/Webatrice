import { isFieldSet } from '@bufbuild/protobuf';
import { Response_PasswordSaltSchema, type LoginParams, type Response_PasswordSalt } from '../../generated';
import { WebClient } from '../../WebClient';
import type { ConnectTarget } from '../../types/WebClientConfig';
import { CommandFailure } from '../../types/CommandFailure';
import { hashPassword, prepareChallengeLogin } from '../../utils';
import { AuthenticationDowngradeError, checkLegacyCredential, PasswordRequiredError } from '../../utils/passwordChallenge';
import { disconnect, login, requestPasswordSalt } from './';
import { rejectLocalLogin } from './loginFailure';
import { prepareAuthentication } from './prepareAuthentication';

export function loginWithoutChallenge(
  options: ConnectTarget & LoginParams & { requirePasswordHash?: boolean }, password?: string,
): void {
  if (options.requirePasswordHash || options.hashedPassword) {
    rejectLocalLogin(options.requirePasswordHash || options.hashedPassword?.startsWith('$scrypt$')
      ? new AuthenticationDowngradeError() : new PasswordRequiredError());
    return;
  }
  login(options, password);
}

export async function loginWithPasswordSalt(
  options: ConnectTarget & LoginParams,
  password: string | undefined,
  salt: Response_PasswordSalt,
): Promise<void> {
  const client = WebClient.instance;
  const { host, port, userName, hashedPassword: stored } = options;
  const target = { host, port, userName };
  const onLost = () => client.response.session.loginFailed();
  const challenge = client.serverSupportsChallengeResponse;
  const hasNonce = challenge && isFieldSet(salt, Response_PasswordSaltSchema.field.nonce);
  const hasScrypt = challenge && (salt.scryptSalt || salt.n || salt.r || salt.p);
  if (!salt.passwordSalt) {
    // Servatrice returns RespOk without an extension for an unregistered
    // guest. Desktop discards the password before submitting that login.
    if (stored || hasNonce || hasScrypt || salt.needsMigration) {
      rejectLocalLogin(new PasswordRequiredError());
    } else {
      login(target);
    }
    return;
  }
  if (salt.passwordSalt.length > 88) {
    rejectLocalLogin(new Error());
    return;
  }
  if (challenge && hasNonce) {
    return prepareAuthentication(
      (signal) => prepareChallengeLogin(salt, password, stored, signal),
      onLost, rejectLocalLogin,
      (prepared) => login({ ...target, hashedPassword: prepared.hashedPassword }, undefined, prepared.credential),
    );
  }

  // 3.1 legacy mode omits the nonce only for old, unmigrated rows.
  if (challenge && (!salt.needsMigration || hasScrypt || salt.passwordSalt.length !== 16)) {
    rejectLocalLogin(new PasswordRequiredError());
    return;
  }
  try {
    checkLegacyCredential(stored, salt.passwordSalt);
    if (!password && !stored) {
      throw new PasswordRequiredError();
    }
  } catch (error) {
    rejectLocalLogin(error);
    return;
  }
  if (stored && !password) {
    login(options);
    return;
  }
  return prepareAuthentication(
    () => hashPassword(salt.passwordSalt, password!),
    onLost, rejectLocalLogin,
    (hashedPassword) => login({ ...target, hashedPassword }),
  );
}

export function loginWithFreshSalt(options: ConnectTarget & LoginParams, password?: string): void {
  const { host, port, userName } = options;
  requestPasswordSalt({ host, port, userName }, {
    onResponse: (response) => {
      void loginWithPasswordSalt(options, password, response);
    },
  }, (failure, responseCode) => {
    WebClient.instance.response.session.loginFailed(responseCode === undefined ? undefined : { responseCode });
    if (failure !== CommandFailure.Disconnected) {
      disconnect();
    }
  });
}
