import { WebClient } from '../../WebClient';
import { StatusEnum } from '../../types/StatusEnum';
import { AuthenticationDowngradeError, PasswordRequiredError } from '../../utils/passwordChallenge';
import { disconnect, updateStatus } from './';

export function rejectLocalLogin(error: unknown): void {
  const reason = error instanceof PasswordRequiredError ? 'passwordRequired'
    : error instanceof AuthenticationDowngradeError ? 'authenticationDowngrade' : 'authenticationUnsupported';
  const message = {
    passwordRequired: 'Login failed: please enter your password to sign in again',
    authenticationDowngrade: 'Login failed: the server requested weaker authentication for a saved verifier',
    authenticationUnsupported: 'Login failed: unable to prepare authentication',
  };
  updateStatus(StatusEnum.DISCONNECTED, message[reason]);
  WebClient.instance.response.session.loginFailed({ localFailure: reason });
  disconnect();
}
