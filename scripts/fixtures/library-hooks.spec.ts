import { expect, test } from 'vitest';
import { PROTOCOL_VERSION, WebClient } from '@cockatrice/sockatrice';
import { installMockWebSocket } from '@cockatrice/sockatrice/testing';
import '@cockatrice/sockatrice/testing/setup-hooks';

test('the published setup hooks create a client', () => {
  expect(installMockWebSocket).toBeTypeOf('function');
  expect(WebClient.instance.protocolVersion).toBe(PROTOCOL_VERSION);
});
