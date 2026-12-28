import { create } from '@bufbuild/protobuf';
import * as Data from '../../src/generated';
import * as utils from '../../src/utils';
import { WebClient } from '../../src/WebClient';
import { StatusEnum } from '../../src/types/StatusEnum';
import { WebSocketConnectReason } from '../../src/types/ConnectOptions';
import { accountPassword } from '../../src/commands/session/accountPassword';
import { loginWithFreshSalt } from '../../src/commands/session/loginWithChallenge';
import {
  connectAndHandshake, connectRaw, createWebClientForTest, getMockResponse, getMockWebSocket, getWebClient, openMockWebSocket,
} from '../../src/testing/setup';
import { findLastSessionCommand } from '../../src/testing/command-capture';
import { buildResponse, buildResponseMessage, buildSessionEventMessage, deliverMessage } from '../../src/testing/protobuf-builders';

function deferredCredential() {
  let resolve!: (value: string) => void;
  const promise = new Promise<string>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function identifyServer(supportsChallengeResponse = true) {
  deliverMessage(buildSessionEventMessage(Data.Event_ServerIdentification_ext, create(Data.Event_ServerIdentificationSchema, {
    protocolVersion: 14, serverOptions: 1, supportsChallengeResponse,
  })));
}

function rejectLoginWithDelayedClose() {
  connectAndHandshake();
  const socket = getMockWebSocket();
  socket.close.mockImplementation(() => {
    socket.readyState = WebSocket.CLOSING;
  });
  const { cmdId } = findLastSessionCommand(Data.Command_Login_ext);
  deliverMessage(buildResponseMessage(buildResponse({ cmdId, responseCode: Data.Response_ResponseCode.RespWrongPassword })));
  expect(socket.readyState).toBe(WebSocket.CLOSING);
  expect(getMockResponse().session.loginFailed).toHaveBeenCalledTimes(1);
  return () => {
    socket.readyState = WebSocket.CLOSED;
    socket.onclose?.();
  };
}

function beginDerivation() {
  let resolve!: (value: { hashedPassword: string; credential: string }) => void;
  let reject!: (reason: Error) => void;
  const pending = new Promise<{ hashedPassword: string; credential: string }>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  const prepare = vi.spyOn(utils, 'prepareChallengeLogin').mockReturnValueOnce(pending);
  connectRaw();
  identifyServer();
  const salt = findLastSessionCommand(Data.Command_RequestPasswordSalt_ext);
  deliverMessage(buildResponseMessage(buildResponse({
    cmdId: salt.cmdId,
    ext: Data.Response_PasswordSalt_ext,
    value: create(Data.Response_PasswordSaltSchema, {
      passwordSalt: 'c2FsdA==', n: 1024, r: 8, p: 1, nonce: new Uint8Array(32),
    }),
  })));
  expect(prepare).toHaveBeenCalledTimes(1);
  return { pending, resolve, reject };
}

it('keeps the pending login when the rejected socket closes while a retry connects', () => {
  const finishClose = rejectLoginWithDelayedClose();
  getWebClient().request.authentication.login({ host: 'second', port: '4748', userName: 'bob', password: 'retry' });
  const retry = getMockWebSocket();
  expect(retry.readyState).toBe(WebSocket.CONNECTING);
  finishClose();
  expect(getWebClient().status).toBe(StatusEnum.CONNECTING);
  openMockWebSocket();
  identifyServer();
  expect(findLastSessionCommand(Data.Command_RequestPasswordSalt_ext).value.userName).toBe('bob');
  expect(retry.close).not.toHaveBeenCalled();
});

it('keeps the retry and its proof when the rejected socket closes during derivation', async () => {
  const finishClose = rejectLoginWithDelayedClose();
  const { pending, resolve } = beginDerivation();
  const retry = getMockWebSocket();
  finishClose();
  vi.advanceTimersByTime(1_000);
  resolve({ hashedPassword: '$challenge$new$reply', credential: '$scrypt$stored' });
  await pending;
  await Promise.resolve();
  expect(getMockWebSocket()).toBe(retry);
  expect(getMockResponse().session.loginFailed).toHaveBeenCalledTimes(1);
  expect(findLastSessionCommand(Data.Command_Login_ext).value.hashedPassword).toBe('$challenge$new$reply');
});

it.each(['resolve', 'reject'] as const)('ignores a superseded key derivation that later %ss', async (outcome) => {
  const { pending, resolve, reject } = beginDerivation();
  connectRaw({ host: 'new-server', userName: 'bob' });
  const currentSocket = getMockWebSocket();
  if (outcome === 'resolve') {
    resolve({ hashedPassword: '$challenge$old$reply', credential: '$scrypt$stored' });
  } else {
    reject(new Error('Key derivation failed'));
  }
  await pending.catch(() => undefined);
  await Promise.resolve();
  expect(currentSocket.send).not.toHaveBeenCalled();
  expect(currentSocket.close).not.toHaveBeenCalled();
  expect(getMockResponse().session.loginFailed).not.toHaveBeenCalled();
  expect(getMockResponse().session.loginSuccessful).not.toHaveBeenCalled();
});

it('ignores key derivation after teardown', async () => {
  const { pending, reject } = beginDerivation();
  const previousResponse = getMockResponse();
  WebClient.dispose();
  createWebClientForTest();
  connectRaw({ host: 'new-server', userName: 'bob' });
  const socket = getMockWebSocket();
  reject(new Error('Key derivation failed'));
  await pending.catch(() => undefined);
  await Promise.resolve();
  expect(previousResponse.session.loginFailed).not.toHaveBeenCalled();
  expect(getMockResponse().session.loginFailed).not.toHaveBeenCalled();
  expect(socket.send).not.toHaveBeenCalled();
  expect(socket.close).not.toHaveBeenCalled();
});

it.each(['legacy', 'challenge', 'fresh'] as const)('settles %s salt login when the socket closes', (path) => {
  connectRaw();
  if (path === 'fresh') {
    loginWithFreshSalt({ host: 'localhost', port: '4748', userName: 'alice' }, 'password');
  } else {
    identifyServer(path === 'challenge');
  }
  expect(findLastSessionCommand(Data.Command_RequestPasswordSalt_ext).value.userName).toBe('alice');
  const socket = getMockWebSocket();
  socket.readyState = WebSocket.CLOSED;
  socket.onclose?.({ code: 1006, reason: '', wasClean: false } as CloseEvent);
  expect(getMockResponse().session.loginFailed).toHaveBeenCalledExactlyOnceWith(undefined);
  expect(getWebClient().status).toBe(StatusEnum.RECONNECTING);
  expect(socket.close).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1000);
  expect(getMockWebSocket()).not.toBe(socket);
});

it.each(['resolve', 'reject'] as const)('settles a socket drop during key derivation that later %ss', async (outcome) => {
  const { pending, resolve, reject } = beginDerivation();
  const socket = getMockWebSocket();
  socket.readyState = WebSocket.CLOSED;
  socket.onclose?.({ code: 1006, reason: '', wasClean: false } as CloseEvent);
  expect(getMockResponse().session.loginFailed).toHaveBeenCalledExactlyOnceWith();
  expect(getWebClient().status).toBe(StatusEnum.RECONNECTING);
  vi.advanceTimersByTime(1000);
  openMockWebSocket();
  const reconnectedSocket = getMockWebSocket();
  expect(reconnectedSocket).not.toBe(socket);
  if (outcome === 'resolve') {
    resolve({ hashedPassword: '$challenge$old$reply', credential: '$scrypt$stored' });
  } else {
    reject(new Error('Key derivation failed'));
  }
  await pending.catch(() => undefined);
  await Promise.resolve();
  expect(getMockResponse().session.loginFailed).toHaveBeenCalledTimes(1);
  expect(reconnectedSocket.send).not.toHaveBeenCalled();
  expect(reconnectedSocket.close).not.toHaveBeenCalled();
  expect(getWebClient().status).toBe(StatusEnum.CONNECTED);
});

it.each([
  ['register', WebSocketConnectReason.REGISTER, { password: 'secret', email: '', country: '', realName: '' }, 'registrationFailed'],
  ['reset', WebSocketConnectReason.PASSWORD_RESET, { newPassword: 'secret', token: 'token' }, 'resetPasswordFailed'],
] as const)('settles %s once when the socket drops during verifier generation', async (_name, reason, fields, failure) => {
  let resolve!: (verifier: string) => void;
  const pending = new Promise<string>((onResolve) => {
    resolve = onResolve;
  });
  vi.spyOn(utils, 'generatePasswordVerifier').mockReturnValueOnce(pending);
  connectRaw({ reason, ...fields } as never);
  identifyServer();
  const socket = getMockWebSocket();
  socket.readyState = WebSocket.CLOSED;
  socket.onclose?.({ code: 1006, reason: '', wasClean: false } as CloseEvent);
  expect(getMockResponse().session[failure]).toHaveBeenCalledTimes(1);

  vi.advanceTimersByTime(1000);
  openMockWebSocket();
  const reconnectedSocket = getMockWebSocket();
  expect(reconnectedSocket).not.toBe(socket);
  resolve('$scrypt$32768$8$1$c2FsdA==$a2V5');
  await pending;
  await Promise.resolve();
  expect(getMockResponse().session[failure]).toHaveBeenCalledTimes(1);
  expect(reconnectedSocket.send).not.toHaveBeenCalled();
});

it('keeps the new server info when a replaced registration finishes its verifier', async () => {
  let resolve!: (verifier: string) => void;
  const pending = new Promise<string>((onResolve) => {
    resolve = onResolve;
  });
  vi.spyOn(utils, 'generatePasswordVerifier').mockReturnValueOnce(pending);
  connectRaw({ reason: WebSocketConnectReason.REGISTER, password: 'secret', email: '', country: '', realName: '' } as never);
  identifyServer();
  const updateInfo = getMockResponse().session.updateInfo;
  expect(updateInfo).toHaveBeenCalledTimes(1);

  connectRaw({ host: 'new-server', userName: 'bob' });
  resolve('$scrypt$32768$8$1$c2FsdA==$a2V5');
  await pending;
  await Promise.resolve();
  expect(updateInfo).toHaveBeenCalledTimes(1);
  expect(getMockWebSocket().send).not.toHaveBeenCalled();
});

it.each([
  ['login', WebSocketConnectReason.LOGIN, {}],
  ['registration', WebSocketConnectReason.REGISTER, { email: '', country: '', realName: '' }],
  ['activation', WebSocketConnectReason.ACTIVATE_ACCOUNT, { token: 'token' }],
  ['reset', WebSocketConnectReason.PASSWORD_RESET, { newPassword: 'new', token: 'token' }],
] as const)('discards a late legacy %s hash after changing hosts', async (_name, reason, fields) => {
  const deferred = deferredCredential();
  const hash = vi.spyOn(utils, 'hashPassword').mockReturnValueOnce(deferred.promise);
  connectRaw({ reason, ...fields } as never);
  identifyServer(false);
  if (reason !== WebSocketConnectReason.REGISTER) {
    const salt = findLastSessionCommand(Data.Command_RequestPasswordSalt_ext);
    deliverMessage(buildResponseMessage(buildResponse({
      cmdId: salt.cmdId,
      ext: Data.Response_PasswordSalt_ext,
      value: create(Data.Response_PasswordSaltSchema, { passwordSalt: '0123456789ABCDEF' }),
    })));
  }
  expect(hash).toHaveBeenCalled();
  connectRaw({ host: 'second', userName: 'bob' });
  const socket = getMockWebSocket();
  deferred.resolve('old-host-credential');
  await deferred.promise;
  await Promise.resolve();
  expect(socket.send).not.toHaveBeenCalled();
  expect(socket.close).not.toHaveBeenCalled();
});

it.each([true, false])('does not send a password change to another host (challenge %s)', async (challenge) => {
  connectRaw();
  const client = getWebClient();
  client.serverSupportsChallengeResponse = challenge;
  client.serverSupportsPasswordHash = true;
  const deferred = deferredCredential();
  const derive = vi.spyOn(utils, challenge ? 'generatePasswordVerifier' : 'hashPassword').mockReturnValueOnce(deferred.promise);
  const result = accountPassword('old-password', 'new-password');
  expect(derive).toHaveBeenCalled();
  connectRaw({ host: 'second', userName: 'bob' });
  const socket = getMockWebSocket();
  deferred.resolve('old-host-credential');
  await result;
  expect(socket.send).not.toHaveBeenCalled();
  expect(socket.close).not.toHaveBeenCalled();
});
