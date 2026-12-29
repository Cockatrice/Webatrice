// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { create, setExtension, toBinary } from '@bufbuild/protobuf';
import { Event_ServerIdentification_ext, Event_ServerIdentificationSchema, ServerMessageSchema,
  ServerMessage_MessageType, SessionEventSchema } from '@cockatrice/sockatrice/generated';
import globalSetup from './global-setup';

const frame = vi.hoisted(() => ({ bytes: new Uint8Array() }));
vi.mock('ws', () => ({ default: class {
  close() {}
  on(event: string, callback: (data: Uint8Array) => void) {
    if (event === 'message') {
      queueMicrotask(() => callback(frame.bytes));
    }
    return this;
  }
} }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it.each([
  ['3.1.0 ()', 'custom/servatrice:stable', true],
  ['3.2.0-beta (2026-11-03)', 'custom/servatrice:3.0', true],
  ['3.0.0 ()', 'custom/servatrice:master', false],
  ['Development-3.1.0-beta.7', 'custom/servatrice:3.1', false],
])('records advertised version %s independently of image %s', async (version, image, hasReports) => {
  vi.stubEnv('SERVATRICE_IMAGE', image);
  vi.stubEnv('SERVATRICE_ADVERTISED_VERSION', undefined);
  vi.stubEnv('SERVATRICE_CAPABILITIES', undefined);
  const sessionEvent = create(SessionEventSchema);
  setExtension(sessionEvent, Event_ServerIdentification_ext, create(Event_ServerIdentificationSchema, { serverVersion: version }));
  const message = create(ServerMessageSchema, { messageType: ServerMessage_MessageType.SESSION_EVENT, sessionEvent });
  frame.bytes = toBinary(ServerMessageSchema, message);
  await globalSetup({ workers: 4 });
  expect(process.env.SERVATRICE_ADVERTISED_VERSION).toBe(version);
  expect(process.env.SERVATRICE_CAPABILITIES?.split(',').includes('reports')).toBe(hasReports);
});
