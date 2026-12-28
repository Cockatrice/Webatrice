import { createHash } from 'node:crypto';
import { create } from '@bufbuild/protobuf';
import * as Data from '../../src/generated';
import { connectAndHandshakeWithSalt, getMockResponse, getMockWebSocket, getWebClient } from '../../src/testing/setup';
import { findLastSessionCommand } from '../../src/testing/command-capture';
import { buildResponse, buildResponseMessage, deliverMessage } from '../../src/testing/protobuf-builders';

const password = 'typed-pässword';
const salt = '0123456789ABCDEF';
const verifier = `$scrypt$1024$8$1$c2FsdA==$${Buffer.alloc(64, 42).toString('base64')}`;
let bytes = Buffer.from(salt + password);
for (let i = 0; i < 1000; i++) {
  bytes = createHash('sha512').update(bytes).digest();
}
const expectedHash = salt + bytes.toString('base64');

it('hashes a typed password after the saved verifier is removed on a non-challenge server', async () => {
  connectAndHandshakeWithSalt({ password });
  const request = findLastSessionCommand(Data.Command_RequestPasswordSalt_ext);
  deliverMessage(buildResponseMessage(buildResponse({
    cmdId: request.cmdId,
    ext: Data.Response_PasswordSalt_ext,
    value: create(Data.Response_PasswordSaltSchema, { passwordSalt: salt }),
  })));
  await vi.waitFor(() => expect(findLastSessionCommand(Data.Command_Login_ext).value.hashedPassword).toBe(expectedHash));
  const login = findLastSessionCommand(Data.Command_Login_ext).value;
  expect(login.password).toBe('');
  expect(JSON.stringify(login)).not.toContain('$scrypt$');
  expect(getMockResponse().session.loginFailed).not.toHaveBeenCalled();
});

it.each([undefined, password])('refuses downgrade of a saved verifier on a non-challenge server', (typed) => {
  connectAndHandshakeWithSalt({ password: typed, hashedPassword: verifier });
  const request = findLastSessionCommand(Data.Command_RequestPasswordSalt_ext);
  deliverMessage(buildResponseMessage(buildResponse({
    cmdId: request.cmdId,
    ext: Data.Response_PasswordSalt_ext,
    value: create(Data.Response_PasswordSaltSchema, { passwordSalt: salt }),
  })));
  expect(() => findLastSessionCommand(Data.Command_Login_ext)).toThrow();
  expect(getMockResponse().session.loginFailed).toHaveBeenCalledExactlyOnceWith({ localFailure: 'authenticationDowngrade' });
  expect(getMockWebSocket().close).toHaveBeenCalledTimes(1);
  expect(getWebClient().serverSupportsChallengeResponse).toBe(false);
});
