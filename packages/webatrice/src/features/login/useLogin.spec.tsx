import { ReactNode } from 'react';
import { act, renderHook, screen } from '@testing-library/react';
import { combineReducers } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';

import { attachResponseHandlers, createStore, server } from '@cockatrice/datatrice';
import { WebClientContext } from '@cockatrice/datatrice/react';
import { Response_ResponseCode } from '@cockatrice/sockatrice/generated';
import { WebsocketTypes } from '@cockatrice/sockatrice/types';

import { rootReducerMap, type RootState } from '../../store';
import {
  connectedState,
  createMockWebClient,
  disconnectedState,
  makeUser,
} from '../../__test-utils__';
import { ToastProvider } from '../../components/Toast/ToastContext';
import { makeKnownHostsHook, makeHost } from '../../feature-widgets/known-hosts/__mocks__/useKnownHosts';

vi.mock('./useAutoLogin', () => ({ useAutoLogin: vi.fn() }));
vi.mock('../../feature-widgets/known-hosts/useKnownHosts');
vi.mock('react-i18next', async (orig) => {
  const actual = await orig<typeof import('react-i18next')>();
  return {
    ...actual,
    useTranslation: () => ({
      t: (k: string, values?: { until?: string }) => values?.until ? `${k}: ${values.until}` : k,
    }),
  };
});

import { forgetPassword, useKnownHosts } from '../../feature-widgets/known-hosts/useKnownHosts';
import type { LoginFormValues } from './forms/LoginForm/loginFormSchema';
import { useLogin } from './useLogin';
import { loginAttempt } from './loginAttempt';

const reducer = combineReducers(rootReducerMap);

function setup(preloadedState: Partial<RootState>) {
  const hostsUpdate = vi.fn();
  vi.mocked(useKnownHosts).mockReturnValue(
    makeKnownHostsHook({ update: hostsUpdate }),
  );
  const webClient = createMockWebClient();
  const store = createStore<RootState>({ reducer, preloadedState });
  vi.mocked(webClient.request.authentication.login).mockImplementation(({ host, port }) => {
    store.dispatch(server.Actions.connectionAttempted());
    Object.assign(webClient.socket, { target: { host, port } });
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <Provider store={store}>
        <WebClientContext value={webClient}>
          <ToastProvider>{children}</ToastProvider>
        </WebClientContext>
      </Provider>
    );
  }
  const { result, rerender, unmount } = renderHook(() => useLogin(), { wrapper: Wrapper });
  return { result, rerender, unmount, webClient, store, hostsUpdate };
}

const makeLoginValues = (overrides: Partial<LoginFormValues> = {}): LoginFormValues => ({
  userName: 'user',
  password: 'pw',
  remember: false,
  autoConnect: false,
  selectedHost: makeHost({ host: 'h.example', port: '1' }),
  ...overrides,
});

describe('useLogin', () => {
  beforeEach(() => {
    loginAttempt.reset();
  });

  describe('loginFailed', () => {
    const attempt = (result: { current: ReturnType<typeof useLogin> }) => {
      act(() => {
        result.current.handleLogin(makeLoginValues({ selectedHost: makeHost() }));
      });
    };

    it('is set by a rejection that carries no response code (salt timeout, registration required)', () => {
      const { result, store } = setup(disconnectedState);
      attempt(result);
      expect(result.current.loginFailed).toBe(false);

      act(() => {
        store.dispatch(server.Actions.loginFailed(undefined));
      });

      expect(store.getState().server.loginFailureCode).toBeNull();
      expect(result.current.loginFailed).toBe(true);
    });

    it('ignores a failed test socket but ends the attempt when the login socket closes', () => {
      const { result, store } = setup(disconnectedState);
      attempt(result);
      act(() => {
        store.dispatch(server.Actions.testConnectionFailed());
        store.dispatch(server.Actions.connectUnreachable());
      });
      expect(result.current.loginFailed).toBe(false);
      expect(result.current.submitButtonDisabled).toBe(true);
      act(() => {
        store.dispatch(server.Actions.disconnected());
      });
      expect(result.current.loginFailed).toBe(true);
      expect(result.current.submitButtonDisabled).toBe(false);
    });

    it('is cleared by a new attempt', () => {
      const { result, store } = setup(disconnectedState);
      attempt(result);
      act(() => {
        store.dispatch(server.Actions.loginFailed({ responseCode: Response_ResponseCode.RespWrongPassword }));
      });
      expect(result.current.loginFailed).toBe(true);

      attempt(result);
      expect(result.current.loginFailed).toBe(false);
    });

    it('is cleared when another server is selected', () => {
      const { result, rerender, store } = setup(disconnectedState);
      attempt(result);
      act(() => {
        store.dispatch(server.Actions.loginFailed(undefined));
      });
      expect(result.current.loginFailed).toBe(true);

      const other = makeHost({ id: 2, host: 'other.example', port: '443' });
      vi.mocked(useKnownHosts).mockReturnValue(
        makeKnownHostsHook({ value: { hosts: [other], selectedHost: other } }),
      );
      rerender();
      expect(result.current.loginFailed).toBe(false);
    });

    it('ignores failures outside a sign-in attempt, such as a registration', () => {
      const { result, store } = setup(disconnectedState);
      act(() => {
        store.dispatch(server.Actions.connectionFailed());
      });
      expect(result.current.loginFailed).toBe(false);
    });
  });

  it('sends lowercase country codes during registration', () => {
    const { result, webClient } = setup(disconnectedState);
    act(() => result.current.handleRegistrationDialogSubmit({
      userName: 'user', password: 'pw', passwordConfirm: 'pw', email: '', emailConfirm: '', realName: '',
      country: 'US', selectedHost: makeHost(),
    }));
    expect(webClient.request.authentication.register).toHaveBeenCalledWith(expect.objectContaining({ country: 'us' }));
  });

  it('exposes the description and disconnected isConnected flag from server state', () => {
    const { result } = setup({
      ...disconnectedState,
      server: {
        ...disconnectedState.server,
        status: {
          ...disconnectedState.server.status,
          description: 'welcome',
        },
      },
    });

    expect(result.current.isConnected).toBe(false);
    expect(result.current.description).toBe('welcome');
    expect(result.current.dialogState.passwordResetRequestDialog).toBe(false);
  });

  it('handleLogin dispatches authentication.login through the web client', () => {
    const { result, webClient } = setup(disconnectedState);

    act(() => {
      result.current.handleLogin(makeLoginValues({ userName: 'joe', password: 'pw' }));
    });

    expect(webClient.request.authentication.login).toHaveBeenCalled();
    const call = vi.mocked(webClient.request.authentication.login).mock.calls[0][0];
    expect(call).toMatchObject({ userName: 'joe', password: 'pw' });
  });

  it('handleLogin sends the stored hashedPassword when remember is set and password is empty', () => {
    const { result, webClient } = setup(disconnectedState);
    const host = makeHost({ userName: 'joe', hashedPassword: 'hp' });

    act(() => {
      result.current.handleLogin(makeLoginValues({
        userName: 'joe',
        password: '',
        remember: true,
        selectedHost: host,
      }));
    });

    const call = vi.mocked(webClient.request.authentication.login).mock.calls[0][0];
    expect(call.hashedPassword).toBe('hp');
  });

  it.each([
    ['alice', 'alice', true],
    ['ALICE', 'alice', true],
    ['bob', 'alice', false],
    ['alice', undefined, false],
  ])('uses the saved verifier with typed password only for its saved account (%s / %s)', (userName, savedUserName, expected) => {
    const { result, webClient } = setup(disconnectedState);
    const host = makeHost({ userName: savedUserName, hashedPassword: '$scrypt$saved-verifier' });
    act(() => {
      result.current.handleLogin(makeLoginValues({ userName, password: 'typed', remember: true, selectedHost: host }));
    });
    expect(vi.mocked(webClient.request.authentication.login).mock.calls[0][0].hashedPassword)
      .toBe(expected ? host.hashedPassword : undefined);
  });

  it.each([undefined, 'legacyHash', 'direct'] as const)(
    'sends no credential when Save password is off and the password is blank (permission: %s)', allowWeakerSignIn => {
      const { result, webClient } = setup(disconnectedState);
      const selectedHost = makeHost({ userName: 'alice', remember: true, hashedPassword: '$scrypt$saved-verifier' });
      act(() => result.current.handleLogin(makeLoginValues({
        userName: 'alice', selectedHost, password: '', remember: false, allowWeakerSignIn,
      })));
      const login = vi.mocked(webClient.request.authentication.login).mock.calls[0][0];
      expect(Boolean(login.password || login.hashedPassword)).toBe(false);
      expect(login.requirePasswordHash).toBeUndefined();
    },
  );

  it('does not use another account’s saved verifier with an empty password', () => {
    const { result, webClient } = setup(disconnectedState);
    const host = makeHost({ userName: 'alice', hashedPassword: '$scrypt$saved-verifier' });
    act(() => {
      result.current.handleLogin(makeLoginValues({ userName: 'bob', password: '', remember: true, selectedHost: host }));
    });
    expect(vi.mocked(webClient.request.authentication.login).mock.calls[0][0].hashedPassword).toBeUndefined();
  });

  it('does not accept the next connection’s credential even for the same account and endpoint', async () => {
    const { result, store, hostsUpdate } = setup(disconnectedState);
    const selectedHost = makeHost({ userName: 'alice' });
    act(() => result.current.handleLogin(makeLoginValues({ selectedHost, userName: 'alice', remember: true })));
    expect(result.current.submitButtonDisabled).toBe(true);
    await act(async () => {
      store.dispatch(server.Actions.connectionAttempted());
      store.dispatch(server.Actions.updateUser({ user: makeUser({ name: 'alice' }) }));
      attachResponseHandlers(store).session.loginSuccessful({ hashedPassword: 'replacement' });
    });
    expect(hostsUpdate).not.toHaveBeenCalled();
    expect(result.current.submitButtonDisabled).toBe(false);
  });

  it.each(['success', 'rejection', 'disconnect', 'replacement', 'activation', 'anonymous', 'clear'])(
    'settles an unmounted manual sign-in exactly once on %s', outcome => {
      const { result, store, hostsUpdate, unmount } = setup(disconnectedState);
      const selectedHost = makeHost({ userName: 'alice', hashedPassword: 'saved' });
      const removed = vi.fn();
      const subscribe = store.subscribe;
      const spy = vi.spyOn(store, 'subscribe').mockImplementationOnce(listener => {
        const stop = subscribe(listener);
        return () => {
          removed();
          stop();
        };
      });
      act(() => result.current.handleLogin(makeLoginValues({ userName: 'alice', selectedHost, remember: true })));
      spy.mockRestore();
      unmount();
      expect(removed).not.toHaveBeenCalled();
      const session = attachResponseHandlers(store).session;
      const signIn = () => {
        store.dispatch(server.Actions.updateUser({ user: makeUser({ name: 'alice' }) }));
        session.loginSuccessful({ hashedPassword: 'updated' });
      };
      switch (outcome) {
        case 'success': signIn(); break;
        case 'rejection': store.dispatch(server.Actions.loginFailed(undefined)); break;
        case 'disconnect': store.dispatch(server.Actions.disconnected()); break;
        case 'replacement': store.dispatch(server.Actions.connectionAttempted()); break;
        case 'activation': store.dispatch(server.Actions.accountAwaitingActivation({
          options: { host: selectedHost.host, port: selectedHost.port, userName: 'alice' },
        })); break;
        case 'anonymous': session.loginSuccessful({}); break;
        case 'clear': store.dispatch(server.Actions.clearStore()); break;
      }
      expect(removed).toHaveBeenCalledOnce();
      signIn();
      expect(hostsUpdate.mock.calls.length).toBe(outcome === 'success' ? 1 : 0);
      if (outcome === 'success') {
        const snapshot = hostsUpdate.mock.calls[0][2];
        expect('password' in snapshot || 'hashedPassword' in snapshot).toBe(false);
      }
    },
  );

  it('warns if turning off Save password succeeds at login but fails to remove the local credential', async () => {
    const { result, store, hostsUpdate } = setup(disconnectedState);
    hostsUpdate.mockRejectedValueOnce(new Error('aborted'));
    const selectedHost = makeHost({ userName: 'alice', hashedPassword: 'saved' });
    act(() => result.current.handleLogin(makeLoginValues({ userName: 'alice', selectedHost })));
    await act(async () => {
      store.dispatch(server.Actions.updateUser({ user: makeUser({ name: 'alice' }) }));
      attachResponseHandlers(store).session.loginSuccessful({});
    });
    expect(screen.getByText('KnownHosts.forgetFailed')).toBeInTheDocument();
  });

  it('RESET_PASSWORD_REQUESTED closes the request dialog and opens the reset dialog', () => {
    const { result, store } = setup(disconnectedState);

    act(() => {
      result.current.openRequestPasswordResetDialog();
    });
    expect(result.current.dialogState.passwordResetRequestDialog).toBe(true);
    act(() => result.current.handleRequestPasswordResetDialogSubmit({ userName: 'alice', email: '', selectedHost: makeHost() }));

    act(() => {
      store.dispatch({ type: server.Types.RESET_PASSWORD_REQUESTED, payload: {} });
    });

    expect(result.current.dialogState.passwordResetRequestDialog).toBe(false);
    expect(result.current.dialogState.resetPasswordDialog).toBe(true);
  });

  it.each(['switch', 'close'])('ignores a late token request after a dialog %s', change => {
    const { result, rerender, store } = setup(disconnectedState);
    act(() => {
      result.current.openRequestPasswordResetDialog();
      result.current.handleRequestPasswordResetDialogSubmit({ userName: 'alice', email: '', selectedHost: makeHost() });
    });
    if (change === 'close') {
      act(() => result.current.closeRequestPasswordResetDialog());
    } else {
      const other = makeHost({ port: '4748' });
      vi.mocked(useKnownHosts).mockReturnValue(makeKnownHostsHook({ value: { hosts: [other], selectedHost: other } }));
      rerender();
    }
    act(() => {
      store.dispatch({ type: server.Types.RESET_PASSWORD_REQUESTED });
    });
    expect(result.current.dialogState.resetPasswordDialog).toBe(false);
  });

  it.each([{ host: 'other.example' }, { port: '4748' }, { userName: 'bob' }])(
    'does not submit a token or new password after a change to %j', change => {
      const { result, webClient } = setup(disconnectedState);
      act(() => result.current.skipTokenRequest('alice'));
      act(() => result.current.handleResetPasswordDialogSubmit({
        userName: change.userName ?? 'alice', token: 'token', newPassword: 'new', passwordAgain: 'new',
        selectedHost: makeHost(change),
      }));
      expect(webClient.request.authentication.resetPassword).not.toHaveBeenCalled();
    },
  );

  it('RESET_PASSWORD_SUCCESS toasts under the key the shipped locales translate', () => {
    const { store } = setup(disconnectedState);

    act(() => {
      store.dispatch({ type: server.Types.RESET_PASSWORD_SUCCESS, payload: {} });
    });

    expect(screen.getByText('Login.toasts.passwordResetSuccessToast')).toBeInTheDocument();
  });

  it('clears only the submitted reset account on success, including after the dialog closes', () => {
    const { result, store } = setup(disconnectedState);
    const host = makeHost();
    act(() => result.current.skipTokenRequest('alice'));
    const reset = () => result.current.handleResetPasswordDialogSubmit({
      userName: 'alice', token: 'token', newPassword: 'new-password', passwordAgain: 'new-password', selectedHost: host,
    });
    act(reset);
    act(() => {
      store.dispatch(server.Actions.resetPasswordFailed());
    });
    expect(forgetPassword).not.toHaveBeenCalled();
    act(reset);
    act(() => result.current.closeResetPasswordDialog());
    host.host = 'changed.example';
    act(() => {
      store.dispatch(server.Actions.updateStatus({ status: { state: WebsocketTypes.StatusEnum.DISCONNECTED, description: null } }));
      store.dispatch(server.Actions.resetPasswordSuccess());
    });
    expect(forgetPassword).toHaveBeenCalledExactlyOnceWith({ host: 'test.example', port: '4747' }, 'alice');
  });

  it('skipTokenRequest stores the user and pivots the dialog to the reset step', () => {
    const { result } = setup(disconnectedState);

    act(() => {
      result.current.openRequestPasswordResetDialog();
    });
    act(() => {
      result.current.skipTokenRequest('jane');
    });

    expect(result.current.userToResetPassword).toBe('jane');
    expect(result.current.dialogState.passwordResetRequestDialog).toBe(false);
    expect(result.current.dialogState.resetPasswordDialog).toBe(true);
  });

  it('handleRegistrationDialogSubmit dispatches authentication.register through the web client', () => {
    const { result, webClient } = setup(disconnectedState);

    act(() => {
      result.current.handleRegistrationDialogSubmit({
        userName: 'newcomer',
        password: 'pw',
        passwordConfirm: 'pw',
        email: 'a@b.com',
        emailConfirm: 'a@b.com',
        country: 'US',
        realName: 'Real Name',
        selectedHost: makeHost(),
      });
    });

    const call = vi.mocked(webClient.request.authentication.register).mock.calls[0][0];
    expect(call).toMatchObject({ userName: 'newcomer', email: 'a@b.com' });
  });

  it('handleAccountActivationDialogSubmit is a no-op until pending activation context is set', () => {
    const { result, webClient } = setup(disconnectedState);

    act(() => {
      result.current.handleAccountActivationDialogSubmit({ token: 'abc' });
    });

    expect(webClient.request.authentication.activateAccount).not.toHaveBeenCalled();
  });

  describe('activation-to-login continuity', () => {
    const pending = { host: 'h.example', port: '1', userName: 'newcomer' };

    function registerThenAwaitActivation() {
      const ctx = setup(disconnectedState);
      act(() => {
        ctx.result.current.handleRegistrationDialogSubmit({
          userName: 'newcomer',
          password: 'secret',
          passwordConfirm: 'secret',
          email: 'a@b.com',
          emailConfirm: 'a@b.com',
          country: 'US',
          realName: '',
          selectedHost: makeHost({ host: pending.host, port: pending.port }),
        });
      });
      act(() => {
        ctx.store.dispatch({ type: server.Types.ACCOUNT_AWAITING_ACTIVATION, payload: { options: pending } });
      });
      return ctx;
    }

    it('carries the registration password into the activation request so the client logs in afterwards', () => {
      const { result, webClient } = registerThenAwaitActivation();
      expect(result.current.dialogState.activationDialog).toBe(true);

      act(() => {
        result.current.handleAccountActivationDialogSubmit({ token: 'tok' });
      });

      expect(webClient.request.authentication.activateAccount).toHaveBeenCalledWith({
        ...pending,
        token: 'tok',
        password: 'secret',
      });
    });

    it.each(['verifier', 'legacyHash'])('requires manual sign-in after activation when protected by %s', mode => {
      const { result, webClient, store } = setup(disconnectedState);
      const selectedHost = makeHost({ ...pending, hashedPassword: '$scrypt$saved', remember: true });
      act(() => {
        result.current.handleLogin(makeLoginValues({
          selectedHost, userName: pending.userName, remember: mode === 'verifier',
          allowWeakerSignIn: mode === 'legacyHash' ? 'legacyHash' : undefined,
        }));
        store.dispatch(server.Actions.accountAwaitingActivation({ options: pending }));
      });
      act(() => result.current.handleAccountActivationDialogSubmit({ token: 'tok' }));
      expect(Boolean(vi.mocked(webClient.request.authentication.activateAccount).mock.calls[0][0].password)).toBe(false);
      act(() => {
        store.dispatch(server.Actions.accountActivationSuccess());
        store.dispatch(server.Actions.disconnected());
      });
      expect(screen.getByText('Login.toasts.activationSignIn')).toBeInTheDocument();
      expect(result.current.submitButtonDisabled).toBe(false);
      expect(result.current.dialogState.activationDialog).toBe(false);
    });

    it('discards a failed login password before a later activation of the same account', async () => {
      const { result, webClient, store } = setup(disconnectedState);
      await act(async () => {
        result.current.handleLogin(makeLoginValues({ userName: pending.userName }));
        store.dispatch(server.Actions.loginFailed(undefined));
      });
      act(() => {
        store.dispatch(server.Actions.accountAwaitingActivation({ options: pending }));
      });
      act(() => result.current.handleAccountActivationDialogSubmit({ token: 'tok' }));
      expect(Boolean(vi.mocked(webClient.request.authentication.activateAccount).mock.calls[0][0].password)).toBe(false);
    });

    it('carries the login password when the server reports the account is not activated yet', () => {
      const { result, webClient, store } = setup(disconnectedState);
      act(() => {
        result.current.handleLogin(makeLoginValues({ userName: 'newcomer', password: 'pw2' }));
      });
      act(() => {
        store.dispatch({ type: server.Types.ACCOUNT_AWAITING_ACTIVATION, payload: { options: pending } });
      });
      act(() => {
        result.current.handleAccountActivationDialogSubmit({ token: 'tok' });
      });

      const call = vi.mocked(webClient.request.authentication.activateAccount).mock.calls[0][0];
      expect(call.password).toBe('pw2');
    });

    it.each([{ host: 'other.example' }, { port: '2' }, { userName: 'other' }])(
      'never activates another server or account with the submitted password (%j)', changed => {
        const { result, webClient, store } = setup(disconnectedState);
        act(() => result.current.handleLogin(makeLoginValues({ userName: pending.userName })));
        act(() => {
          store.dispatch(server.Actions.accountAwaitingActivation({ options: { ...pending, ...changed } }));
        });
        act(() => result.current.handleAccountActivationDialogSubmit({ token: 'tok' }));
        expect(vi.mocked(webClient.request.authentication.activateAccount).mock.calls[0][0].password).toBeUndefined();
      },
    );

    it('drops the retained password when the activation dialog is cancelled', () => {
      const { result, webClient } = registerThenAwaitActivation();

      act(() => {
        result.current.closeActivateAccountDialog();
      });
      act(() => {
        result.current.handleAccountActivationDialogSubmit({ token: 'tok' });
      });

      const call = vi.mocked(webClient.request.authentication.activateAccount).mock.calls[0][0];
      expect(call.password).toBeUndefined();
    });
  });

  it('shows the description when disconnected with a non-empty description', () => {
    const { result } = setup({
      ...disconnectedState,
      server: {
        ...disconnectedState.server,
        status: {
          ...disconnectedState.server.status,
          description: 'hello',
        },
      },
    });
    expect(result.current.showDescription()).toBe(true);
  });

  it('hides the description when connected', () => {
    const { result } = setup(connectedState);
    expect(result.current.showDescription()).toBe(false);
  });

  it('substitutes the reachability message when disconnected and the last connect never opened', () => {
    const { result } = setup({
      ...disconnectedState,
      server: {
        ...disconnectedState.server,
        connectUnreachable: true,
        status: {
          ...disconnectedState.server.status,
          description: 'Connection Closed',
        },
      },
    });

    expect(result.current.description).toBe('Login.status.serverUnreachable');
    expect(result.current.showDescription()).toBe(true);
  });

  it('keeps the generic description when the last connect was reachable', () => {
    const { result } = setup({
      ...disconnectedState,
      server: {
        ...disconnectedState.server,
        connectUnreachable: false,
        status: {
          ...disconnectedState.server.status,
          description: 'Connection Failed',
        },
      },
    });

    expect(result.current.description).toBe('Connection Failed');
  });

  it.each([
    [Response_ResponseCode.RespPasswordChangeRequired, 'Login.status.passwordChangeRequired'],
    [Response_ResponseCode.RespServerFull, 'Login.status.serverFull'],
    [Response_ResponseCode.RespWrongPassword, 'Login.status.wrongCredentials'],
    [Response_ResponseCode.RespWouldOverwriteOldSession, 'Login.status.activeSession'],
  ])('explains login rejection %s with %s', (loginFailureCode, key) => {
    const { result } = setup({
      ...disconnectedState,
      server: {
        ...disconnectedState.server,
        loginFailureCode,
        status: {
          ...disconnectedState.server.status,
          description: 'Login failed: something',
        },
      },
    });

    expect(result.current.description).toBe(key);
    expect(result.current.showDescription()).toBe(true);
  });

  it.each([
    ['passwordRequired', 'Login.status.passwordRequired'],
    ['authenticationUnsupported', 'Login.status.authenticationUnsupported'],
    ['authenticationDowngrade', 'Login.status.authenticationDowngrade'],
  ] as const)('keeps the explanation for local authentication refusal %s after the socket closes', (localFailure, key) => {
    const { result, store } = setup(disconnectedState);
    act(() => {
      store.dispatch(server.Actions.loginFailed({ localFailure }));
      store.dispatch(server.Actions.updateStatus({
        status: { state: WebsocketTypes.StatusEnum.DISCONNECTED, description: 'Connection Closed' },
      }));
    });
    expect(result.current.description).toBe(key);
    expect(result.current.showDescription()).toBe(true);
  });

  it('shows a login limit deadline supplied in epoch seconds', () => {
    const deadline = 1800000000;
    const { result } = setup({
      ...disconnectedState,
      server: {
        ...disconnectedState.server,
        loginFailureCode: Response_ResponseCode.RespTooManyRequests,
        loginDeniedEndTime: deadline,
      },
    });
    expect(result.current.description).toBe(`Login.status.tooManyRequestsUntil: ${new Date(deadline * 1000).toLocaleString()}`);
    expect(result.current.showDescription()).toBe(true);
  });

  it.each([undefined, null, 0, -1, Infinity, Number.NaN, Number.MAX_SAFE_INTEGER])(
    'uses a generic login limit message without a usable deadline (%s)',
    (loginDeniedEndTime) => {
      const { result } = setup({
        ...disconnectedState,
        server: {
          ...disconnectedState.server,
          loginFailureCode: Response_ResponseCode.RespTooManyRequests,
          loginDeniedEndTime,
        },
      });
      expect(result.current.description).toBe('Login.status.tooManyRequests');
    },
  );

  it('does not show a lingering login limit after connecting', () => {
    const { result } = setup({
      ...connectedState,
      server: {
        ...connectedState.server,
        loginFailureCode: Response_ResponseCode.RespTooManyRequests,
        loginDeniedEndTime: 1800000000,
      },
    });
    expect(result.current.description).toBe(connectedState.server.status.description);
    expect(result.current.showDescription()).toBe(false);
  });

  it('offers the password reset only for a password-change-required rejection', () => {
    const rejectedWith = (loginFailureCode: number) => setup({
      ...disconnectedState,
      server: { ...disconnectedState.server, loginFailureCode },
    }).result.current.passwordChangeRequired;

    expect(rejectedWith(Response_ResponseCode.RespPasswordChangeRequired)).toBe(true);
    expect(rejectedWith(Response_ResponseCode.RespServerFull)).toBe(false);
  });

  it('does not offer the password reset once connected', () => {
    const { result } = setup({
      ...connectedState,
      server: {
        ...connectedState.server,
        loginFailureCode: Response_ResponseCode.RespPasswordChangeRequired,
      },
    });

    expect(result.current.passwordChangeRequired).toBe(false);
  });

  it('passes the denial details to the rejection message', () => {
    const { result } = setup({
      ...disconnectedState,
      server: {
        ...disconnectedState.server,
        loginFailureCode: Response_ResponseCode.RespClientUpdateRequired,
        loginDeniedReason: 'Upgrade your client',
        status: {
          ...disconnectedState.server.status,
          description: 'Login failed: missing features',
        },
      },
    });

    expect(result.current.description).toBe('Upgrade your client');
  });

  it('keeps the status line for a failure with no rejection code', () => {
    const { result } = setup({
      ...disconnectedState,
      server: {
        ...disconnectedState.server,
        status: {
          ...disconnectedState.server.status,
          description: 'Protocol version mismatch: 15',
        },
      },
    });

    expect(result.current.description).toBe('Protocol version mismatch: 15');
  });

  it('closes the registration dialog once the server accepts, so a failed sign-in stays visible', () => {
    const { result, store } = setup(disconnectedState);
    act(() => result.current.openRegistrationDialog());
    expect(result.current.dialogState.registrationDialog).toBe(true);
    act(() => {
      store.dispatch(server.Actions.registrationSuccess());
    });
    expect(result.current.dialogState.registrationDialog).toBe(false);
    expect(screen.getByText('RegisterForm.toast.registerSuccess')).toBeInTheDocument();
  });

  it('leaves the registration dialog open for a rejection it shows itself', () => {
    const { result, store } = setup(disconnectedState);
    act(() => result.current.openRegistrationDialog());
    act(() => {
      store.dispatch(server.Actions.registrationUserNameError({ error: 'Username is taken' }));
      store.dispatch(server.Actions.updateStatus({
        status: { state: WebsocketTypes.StatusEnum.DISCONNECTED, description: 'Registration failed' },
      }));
      store.dispatch(server.Actions.disconnected());
    });
    expect(result.current.dialogState.registrationDialog).toBe(true);
  });

  const noDialogs = {
    passwordResetRequestDialog: false,
    resetPasswordDialog: false,
    registrationDialog: false,
    activationDialog: false,
  };

  it('closes every dialog when a submitted connection fails, so the reason is visible', () => {
    const { result, store } = setup(disconnectedState);
    act(() => {
      result.current.openRegistrationDialog();
      result.current.openRequestPasswordResetDialog();
    });
    act(() => {
      store.dispatch(server.Actions.connectionFailed());
    });
    expect(result.current.dialogState).toEqual(noDialogs);
  });

  it('keeps an unsubmitted dialog open when a background server check fails', () => {
    const { result, store } = setup(disconnectedState);
    act(() => {
      result.current.openRegistrationDialog();
    });
    act(() => {
      store.dispatch(server.Actions.testConnectionFailed());
      store.dispatch(server.Actions.connectUnreachable());
    });
    expect(result.current.dialogState.registrationDialog).toBe(true);
  });

  it('allows another attempt after a disconnect that carries no login failure', () => {
    const { result, store } = setup(disconnectedState);
    act(() => {
      result.current.handleLogin(makeLoginValues());
    });
    expect(result.current.submitButtonDisabled).toBe(true);
    act(() => {
      store.dispatch(server.Actions.updateStatus({
        status: { state: WebsocketTypes.StatusEnum.DISCONNECTED, description: 'Protocol version mismatch: 15' },
      }));
      store.dispatch(server.Actions.disconnected());
    });
    expect(result.current.submitButtonDisabled).toBe(false);
  });

  it('does not surface the reachability message once connected, even if the flag lingers', () => {
    const { result } = setup({
      ...connectedState,
      server: {
        ...connectedState.server,
        connectUnreachable: true,
      },
    });

    expect(result.current.description).not.toBe('Login.status.serverUnreachable');
    expect(result.current.showDescription()).toBe(false);
  });
});
