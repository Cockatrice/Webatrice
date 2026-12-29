import { createHmac, createHash, scryptSync } from 'node:crypto';
import { create } from '@bufbuild/protobuf';
import { Route, Routes } from 'react-router-dom';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server, withLoginCredential } from '@cockatrice/datatrice';
import { Login } from '@app/features/login';
import BootSession, { prepareBootSession } from '../../../src/BootSession';
import { useLogin } from '../../../src/features/login/useLogin';
import { HostDTO, SettingDTO } from '@app/services';
import { APP_USER, RouteEnum } from '@app/types';
import { settingsStore } from '../../../src/hooks/useSettings';
import { knownHostsStore, updateKnownHost } from '../../../src/feature-widgets/known-hosts/useKnownHosts';
import { autoLoginGate } from '../../../src/features/login/useAutoLogin';
import { loginAttempt } from '../../../src/features/login/loginAttempt';
import { testI18n } from '../../../src/__test-utils__/renderWithProviders';
import loginMessages from '../../../src/features/login/Login.i18n.json';
import formMessages from '../../../src/features/login/forms/LoginForm/LoginForm.i18n.json';
import {
  Command_ForgotPasswordReset_ext,
  Command_Login_ext,
  Command_Register_ext,
  Command_RequestPasswordSalt_ext,
  Event_ServerIdentificationSchema,
  Event_ServerIdentification_ServerOptions,
  Event_ServerIdentification_ext,
  Response_LoginSchema,
  Response_Login_ext,
  Response_PasswordSaltSchema,
  Response_PasswordSalt_ext,
  Response_ResponseCode,
  ServerInfo_UserSchema,
} from '@cockatrice/sockatrice/generated';
import { WebsocketTypes } from '@cockatrice/sockatrice/types';
import { PROTOCOL_VERSION, getMockWebSocket, getWebClient, openMockWebSocket } from '../helpers/setup';
import { buildResponse, buildResponseMessage, buildSessionEventMessage, deliverMessage } from '../helpers/protobuf-builders';
import { findAllSessionCommands, findLastSessionCommand } from '../helpers/command-capture';
import { resetDexie } from '../services/dexie/resetDexie';
import { renderAppScreen, store } from './helpers';

const saltBytes = Buffer.from('0123456789abcdef');
const verifierKey = scryptSync('secret', saltBytes, 64, { N: 1024, r: 8, p: 1 });
const verifier = `$scrypt$1024$8$1$${saltBytes.toString('base64')}$${verifierKey.toString('base64')}`;
const nonce = Uint8Array.from({ length: 32 }, (_, i) => i);

function startBackgroundProbe() {
  getWebClient().testConnect({ host: 'server.example', port: '4748' });
  return getMockWebSocket();
}

function identifyServer(secure = true, challenge = secure) {
  openMockWebSocket();
  deliverMessage(buildSessionEventMessage(Event_ServerIdentification_ext, create(Event_ServerIdentificationSchema, {
    protocolVersion: PROTOCOL_VERSION,
    serverVersion: '3.1.2',
    serverOptions: secure ? Event_ServerIdentification_ServerOptions.SupportsPasswordHash : 0,
    supportsChallengeResponse: challenge,
  })));
}

const directPasswordChoice = () =>
  screen.getByRole('checkbox', { name: formMessages.LoginForm.label.allowDirectPassword });

async function mountLogin(hashedPassword?: string, secure = true, autoConnect = false) {
  const setting = new SettingDTO(APP_USER);
  setting.autoConnect = autoConnect;
  setting.signInCardArt = false;
  await setting.save();
  const hostId = Number(await HostDTO.add({
    name: 'Test Server', host: 'server.example', port: '4748', editable: false,
    lastSelected: true, userName: 'alice', remember: true, hashedPassword, supportsHashedPassword: true,
  }));
  await settingsStore.whenReady();
  await knownHostsStore.whenReady();
  const rendered = renderAppScreen(autoConnect ? (
    <BootSession preparation={prepareBootSession()}>
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path={RouteEnum.REPLAYS} element={<div>Replay library</div>} />
      </Routes>
    </BootSession>
  ) : <Login />);
  await waitFor(() => expect(store.getState().server.testConnectionStatus).toBe('testing'));
  await act(async () => identifyServer(secure));
  if (secure) {
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Save password' })).toBeChecked());
  } else {
    await waitFor(() => expect(directPasswordChoice()).not.toBeChecked());
  }
  const password = rendered.container.querySelector<HTMLInputElement>('input[type="password"]')!;
  fireEvent.focus(password);
  fireEvent.change(password, { target: { value: 'secret' } });
  return { hostId, password };
}

async function submitAndChallenge(needsMigration: boolean) {
  const previousSocket = getMockWebSocket();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in and play' }));
  await waitFor(() => expect(getMockWebSocket()).not.toBe(previousSocket));
  await act(async () => {
    identifyServer();
    const request = findLastSessionCommand(Command_RequestPasswordSalt_ext);
    deliverMessage(buildResponseMessage(buildResponse({
      cmdId: request.cmdId,
      ext: Response_PasswordSalt_ext,
      value: create(Response_PasswordSaltSchema, {
        passwordSalt: needsMigration ? 'legacySalt123456' : saltBytes.toString('base64'),
        needsMigration, nonce, n: 1024, r: 8, p: 1,
      }),
    })));
  });
}

beforeAll(() => {
  testI18n.addResourceBundle('en-US', 'translation', {
    ...loginMessages, ...formMessages,
    Common: { label: { username: 'Username', password: 'Password' } },
  }, true, true);
});

beforeEach(async () => {
  vi.useRealTimers();
  await resetDexie();
  settingsStore.reset();
  knownHostsStore.reset();
  autoLoginGate.hasChecked = true;
  loginAttempt.reset();
});

describe('challenge-response login from the sign-in screen', () => {
  it('preserves typing through a rename but clears it on an account or same-row endpoint change', async () => {
    const { hostId, password } = await mountLogin(verifier);
    const username = screen.getByLabelText('Username');
    fireEvent.change(username, { target: { value: 'ALICE' } });
    await act(async () => {
      await updateKnownHost(hostId, { name: 'Renamed' });
    });
    expect(password.value.length).toBeGreaterThan(0);
    fireEvent.change(username, { target: { value: 'bob' } });
    expect(password).toHaveValue('');
    fireEvent.blur(password);
    expect(screen.queryByLabelText(/saved password/i)).toBeNull();
    fireEvent.change(username, { target: { value: 'alice' } });
    expect(screen.getByLabelText(/saved password/i)).toBe(password);
    fireEvent.focus(password);
    fireEvent.change(password, { target: { value: 'typed' } });
    await act(async () => {
      await updateKnownHost(hostId, { port: '4749' });
    });
    expect(password).toHaveValue('');
    expect(username).toHaveValue('');
    expect(screen.queryByLabelText(/saved password/i)).toBeNull();
  });

  it('retains downgrade protection after a probe with no capabilities until explicitly allowed', async () => {
    await mountLogin(verifier, false);
    const submit = async () => {
      const previous = getMockWebSocket();
      fireEvent.click(screen.getByRole('button', { name: 'Sign in and play' }));
      await waitFor(() => expect(getMockWebSocket()).not.toBe(previous));
      await act(async () => identifyServer(false));
    };

    await submit();
    await waitFor(() => expect(store.getState().server.loginLocalFailure).toBe('authenticationDowngrade'));
    expect(findAllSessionCommands(Command_Login_ext)).toHaveLength(0);
    expect(findAllSessionCommands(Command_RequestPasswordSalt_ext)).toHaveLength(0);
    expect(screen.getByText(loginMessages.Login.status.directPassword)).toBeInTheDocument();
    expect(directPasswordChoice()).not.toBeChecked();

    fireEvent.click(directPasswordChoice());
    await submit();
    expect(findAllSessionCommands(Command_Login_ext)).toHaveLength(1);
    expect(Boolean(findLastSessionCommand(Command_Login_ext).value.password)).toBe(true);
    expect(directPasswordChoice()).not.toBeChecked();
  });

  it('does not transfer an opt-out to a weaker probe or a different account', async () => {
    const { hostId } = await mountLogin(verifier);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Save password' }));
    await act(async () => {
      await updateKnownHost(hostId, { supportsHashedPassword: false });
    });
    expect(directPasswordChoice()).not.toBeChecked();
    fireEvent.click(directPasswordChoice());
    const username = screen.getByLabelText('Username');
    fireEvent.change(username, { target: { value: 'bob' } });
    fireEvent.change(username, { target: { value: 'alice' } });
    expect(directPasswordChoice()).not.toBeChecked();
  });

  it('never persists a replacement registration login over an outstanding boot login', async () => {
    const setting = new SettingDTO(APP_USER);
    setting.autoConnect = true;
    await setting.save();
    const id = Number(await HostDTO.add({
      name: 'Original server', host: 'server.example', port: '4748', editable: false,
      lastSelected: true, userName: 'alice', remember: true, hashedPassword: verifier,
    }));
    autoLoginGate.hasChecked = false;
    const client = getWebClient();
    const view = renderAppScreen(<BootSession preparation={prepareBootSession()}><span /></BootSession>);
    await waitFor(() => expect(client.socket.target?.host).toBe('server.example'));
    expect(autoLoginGate.source).toBe('boot');
    expect(autoLoginGate.inFlight).toBe(true);
    act(() => {
      client.request.authentication.register({
        host: 'other.example', port: '4748', userName: 'alice', password: 'new', country: 'us', email: '', realName: '',
      });
      identifyServer(true, false);
    });
    await waitFor(() => expect(findAllSessionCommands(Command_Register_ext)).toHaveLength(1));
    await act(async () => {
      deliverMessage(buildResponseMessage(buildResponse({
        cmdId: findLastSessionCommand(Command_Register_ext).cmdId,
        responseCode: Response_ResponseCode.RespRegistrationAccepted,
      })));
      deliverMessage(buildResponseMessage(buildResponse({
        cmdId: findLastSessionCommand(Command_Login_ext).cmdId, ext: Response_Login_ext,
        value: create(Response_LoginSchema, { userInfo: create(ServerInfo_UserSchema, { name: 'alice' }) }),
      })));
    });
    expect(store.getState().server.user?.name).toBe('alice');
    expect(autoLoginGate.inFlight).toBe(false);
    expect((await HostDTO.get(id)).hashedPassword === verifier).toBe(true);
    view.unmount();
  });

  it('forgets the saved credential despite a failed background probe and a closed reset dialog', async () => {
    const id = Number(await HostDTO.add({
      name: 'Test Server', host: 'server.example', port: '4748', editable: false,
      lastSelected: true, userName: 'alice', remember: true, hashedPassword: verifier,
    }));
    const { selectedHost } = await knownHostsStore.whenReady();
    function Reset() {
      const login = useLogin();
      return (
        <button onClick={() => {
          login.skipTokenRequest('alice');
          login.handleResetPasswordDialogSubmit({
            userName: 'alice', selectedHost, token: 'token', newPassword: 'new', passwordAgain: 'new',
          });
          login.closeResetPasswordDialog();
        }}>Reset</button>
      );
    }
    const probe = startBackgroundProbe();
    const view = renderAppScreen(<Reset />);
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    view.unmount();
    identifyServer(false);
    const { cmdId } = findLastSessionCommand(Command_ForgotPasswordReset_ext);
    probe.onerror?.();
    expect(store.getState().server.connectUnreachable).toBe(true);
    deliverMessage(buildResponseMessage(buildResponse({ cmdId })));
    await waitFor(async () => expect(Boolean((await HostDTO.get(id)).hashedPassword)).toBe(false));
    expect(knownHostsStore.peek()?.selectedHost.remember).toBe(false);
  });

  it('refuses a typed password with a saved verifier until Save password is unticked', async () => {
    await mountLogin(verifier);
    await submitAndChallenge(true);
    await waitFor(() => expect(store.getState().server.loginLocalFailure).toBe('authenticationDowngrade'));
    expect(store.getState().server.loginFailureCode).toBeNull();
    expect(findAllSessionCommands(Command_Login_ext)).toHaveLength(0);
    expect(screen.getByText(loginMessages.Login.status.authenticationDowngrade)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Save password' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in and play' })).toBeEnabled());
    await submitAndChallenge(true);
    await waitFor(() => expect(findAllSessionCommands(Command_Login_ext)).toHaveLength(1), { timeout: 30000 });
    let legacyHash = Buffer.from('legacySalt123456secret');
    for (let i = 0; i < 1000; i++) {
      legacyHash = createHash('sha512').update(legacyHash).digest();
    }
    const key = `legacySalt123456${legacyHash.toString('base64')}`;
    expect(findLastSessionCommand(Command_Login_ext).value.hashedPassword).toBe(
      `$challenge$${Buffer.from(nonce).toString('base64')}$${createHmac('sha256', key).update(nonce).digest('base64')}`,
    );
  });

  it.each(['accepted', 'rejected', 'superseded'])(
    'honours a manual opt-out after opening Watch a replay only if the original sign-in succeeds (%s)', async outcome => {
      const { hostId } = await mountLogin(verifier, true, true);
      fireEvent.click(screen.getByRole('checkbox', { name: 'Save password' }));
      await submitAndChallenge(false);
      await waitFor(() => expect(findAllSessionCommands(Command_Login_ext)).toHaveLength(1));
      fireEvent.click(screen.getByRole('link', { name: 'Watch a replay' }));
      expect(await screen.findByText('Replay library')).toBeVisible();
      expect(screen.queryByLabelText('Username')).toBeNull();

      await act(async () => {
        if (outcome === 'superseded') {
          getWebClient().request.authentication.login({ host: 'server.example', port: '4748', userName: 'alice', password: '' });
          identifyServer(false);
        }
        deliverMessage(buildResponseMessage(buildResponse({
          cmdId: findLastSessionCommand(Command_Login_ext).cmdId,
          responseCode: outcome === 'rejected' ? Response_ResponseCode.RespWrongPassword : Response_ResponseCode.RespOk,
          ext: Response_Login_ext,
          value: create(Response_LoginSchema, { userInfo: create(ServerInfo_UserSchema, { name: 'alice' }) }),
        })));
      });
      expect(Boolean(store.getState().server.user)).toBe(outcome !== 'rejected');
      expect(settingsStore.peek()?.autoConnect).toBe(true);
      if (outcome === 'accepted') {
        expect(loginAttempt.get().pending).toBe(false);
      }
      await waitFor(async () => expect((await HostDTO.get(hostId)).remember).toBe(outcome !== 'accepted'));
      expect(Boolean((await HostDTO.get(hostId)).hashedPassword)).toBe(outcome !== 'accepted');
      if (outcome === 'accepted') {
        act(() => {
          store.dispatch(server.Actions.disconnected());
        });
        expect(loginAttempt.get().failed).toBe(false);
      }
    },
  );

  it('saves after a failed background probe without exposing the verifier to Redux snapshots or replay', async () => {
    const { hostId } = await mountLogin();
    const probe = startBackgroundProbe();
    await submitAndChallenge(false);
    await waitFor(() => expect(findAllSessionCommands(Command_Login_ext)).toHaveLength(1), { timeout: 30000 });
    await act(async () => probe.onerror?.());
    expect(store.getState().server.connectUnreachable).toBe(true);
    const snapshots: unknown[] = [];
    const unsubscribe = store.subscribe(() => {
      const { action } = store.getState();
      if (action.type === server.Types.LOGIN_SUCCESSFUL) {
        snapshots.push(action.payload);
      }
    });
    try {
      await act(async () => {
        deliverMessage(buildResponseMessage(buildResponse({
          cmdId: findLastSessionCommand(Command_Login_ext).cmdId,
          ext: Response_Login_ext,
          value: create(Response_LoginSchema, { userInfo: create(ServerInfo_UserSchema, { name: 'alice' }) }),
        })));
      });
      expect(await screen.findByLabelText(/saved password/i)).toHaveValue('');
      expect(knownHostsStore.peek()?.selectedHost.hashedPassword === verifier).toBe(true);
      expect((await HostDTO.get(hostId))?.hashedPassword === verifier).toBe(true);
      expect(snapshots).toEqual([{ loginId: expect.any(Number), options: { missingFeatures: [] } }]);
      const receive = vi.fn();
      withLoginCredential(store, (snapshots[0] as { loginId: number }).loginId, receive);
      expect(receive).not.toHaveBeenCalled();
    } finally {
      unsubscribe();
    }
  });

  it('does not persist the derived verifier when the server rejects the typed password', async () => {
    const { hostId, password } = await mountLogin();
    const save = vi.spyOn(HostDTO.prototype, 'save');
    try {
      fireEvent.change(password, { target: { value: 'wrong-password' } });
      await submitAndChallenge(false);
      await waitFor(() => expect(findAllSessionCommands(Command_Login_ext)).toHaveLength(1), { timeout: 30000 });
      await act(async () => {
        deliverMessage(buildResponseMessage(buildResponse({
          cmdId: findLastSessionCommand(Command_Login_ext).cmdId,
          responseCode: Response_ResponseCode.RespWrongPassword,
          ext: Response_Login_ext,
          value: create(Response_LoginSchema, { userInfo: create(ServerInfo_UserSchema, { name: 'alice' }) }),
        })));
      });
      expect(store.getState().server.loginFailureCode).toBe(Response_ResponseCode.RespWrongPassword);
      expect(store.getState().server.status.state).toBe(WebsocketTypes.StatusEnum.DISCONNECTED);
      expect(save).not.toHaveBeenCalled();
      expect((await HostDTO.get(hostId))?.hashedPassword).toBeUndefined();
    } finally {
      save.mockRestore();
    }
  });
});
