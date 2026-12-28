import type { KnownHostsHook } from '@app/feature-widgets/known-hosts';
import type { Host, PendingLoginHost } from '@app/types';
import type { RootState } from '@app/store';
import type { Store } from '@reduxjs/toolkit';
import type { WebClient } from '@cockatrice/sockatrice';
import { server, withLoginCredential } from '@cockatrice/datatrice';
import { matchesLoginEndpoint, sameAccount } from './forms/credentialTarget';
import { loginAttempt } from './loginAttempt';

export function persistLoginCredentials(
  hashedPassword: string | undefined,
  { selectedHost, remember, userName }: { selectedHost: Host | PendingLoginHost; remember: boolean; userName: string },
  update: KnownHostsHook['update'],
): ReturnType<KnownHostsHook['update']> | undefined {
  if (selectedHost.id == null) {
    return;
  }
  // @critical empty-salt servers advertise hash support but return no hash — only persist when one arrived
  const persistCredentials = remember && Boolean(hashedPassword);
  return update(selectedHost.id, {
    remember: persistCredentials,
    userName: persistCredentials ? userName : null,
    hashedPassword: persistCredentials ? hashedPassword : null,
  }, selectedHost);
}

// The login screen can close before its socket replies. Keep only non-secret
// metadata for this connection, never a typed password or reusable verifier.
export function persistOnLoginSuccess(
  store: Store<RootState>, client: WebClient,
  attempt: { selectedHost: PendingLoginHost; remember: boolean; userName: string },
  update: KnownHostsHook['update'], onForgetFailed: () => void,
) {
  const unsubscribe = store.subscribe(() => {
    const state = store.getState();
    const { type, payload } = state.action;
    if (type === server.Types.CONNECTION_ATTEMPTED || type === server.Types.CONNECTION_FAILED
      || type === server.Types.LOGIN_FAILED || type === server.Types.DISCONNECTED
      || type === server.Types.ACCOUNT_AWAITING_ACTIVATION || type === server.Types.CLEAR_STORE) {
      unsubscribe();
      return;
    }
    if (type !== server.Types.LOGIN_SUCCESSFUL) {
      return;
    }
    unsubscribe();
    if (loginAttempt.get().pending) {
      loginAttempt.succeeded();
    }
    if (!matchesLoginEndpoint(attempt.selectedHost, client.socket.target)
      || !sameAccount(attempt.userName, server.Selectors.getUser(state)?.name)) {
      return;
    }
    withLoginCredential(store, (payload as { loginId: number }).loginId, credential => {
      void persistLoginCredentials(credential, attempt, update)?.catch(() => {
        if (!attempt.remember && attempt.selectedHost.hadSavedPassword) {
          onForgetFailed();
        }
      });
    });
  });
}
