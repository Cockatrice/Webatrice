// Playwright global setup. Polls each worker's Servatrice WebSocket port until
// every server is accepting binary frames before any spec runs. The first message
// Servatrice emits on a new connection is its `Event_ServerIdentification`,
// so its advertised version also supplies capability checks to the specs.
//
// The shared e2e compose at `docker/servatrice/docker-compose.e2e.yml`
// already waits for MySQL inside the container before launching servatrice,
// but `up -d` returns as soon as the containers exist — not when the binary
// is ready to accept clients. Hence the additional poll here.

import type { FullConfig } from '@playwright/test';
import WebSocket from 'ws';
import { fromBinary, getExtension, hasExtension } from '@bufbuild/protobuf';

import { serversFor } from './fixtures/server';

const READINESS_TIMEOUT_MS = 120_000;
const POLL_INTERVAL_MS = 1_000;

async function probe(url: string): Promise<string | null> {
  const { Event_ServerIdentification_ext, ServerMessageSchema } = await import('@cockatrice/sockatrice/generated');
  return new Promise((resolve) => {
    const ws = new WebSocket(url);
    let settled = false;
    const done = (version: string | null) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        // A socket that never opened has nothing to close.
      }
      resolve(version);
    };
    const timer = setTimeout(() => done(null), 5_000);
    ws.binaryType = 'arraybuffer';
    ws.on('message', (data) => {
      const bytes = Array.isArray(data) ? Buffer.concat(data) : new Uint8Array(data as ArrayBuffer);
      const message = fromBinary(ServerMessageSchema, bytes);
      if (message.sessionEvent && hasExtension(message.sessionEvent, Event_ServerIdentification_ext)) {
        done(getExtension(message.sessionEvent, Event_ServerIdentification_ext).serverVersion || null);
      }
    });
    ws.on('error', () => done(null));
    ws.on('close', () => done(null));
  });
}

async function waitForServer(port: number, deadline: number): Promise<string> {
  const url = `ws://localhost:${port}`;
  while (Date.now() < deadline) {
    const version = await probe(url);
    if (version) {
      return version;
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
  throw new Error(
    `Servatrice did not become ready on ${url} within ${READINESS_TIMEOUT_MS}ms. ` +
    'Did `npm run test:e2e:up` finish? Check `npm run test:e2e:up` output and ' +
    '`docker compose --env-file ../../.env.e2e --env-file .env.e2e -f ../../docker/servatrice/docker-compose.e2e.yml logs`. ' +
    'A stack left from another version keeps its old database: run `npm run test:e2e:down` and start it again.',
  );
}

export default async function globalSetup({ workers }: Pick<FullConfig, 'workers'>): Promise<void> {
  const deadline = Date.now() + READINESS_TIMEOUT_MS;
  const versions = await Promise.all(serversFor(workers).map(({ port }) => waitForServer(port, deadline)));
  const [version] = versions;
  if (versions.some((other) => other !== version)) {
    throw new Error(`E2e servers advertise different versions: ${versions.join(', ')}`);
  }
  const { server, ServerCapability } = await import('@cockatrice/datatrice');
  process.env.SERVATRICE_ADVERTISED_VERSION = version;
  process.env.SERVATRICE_CAPABILITIES = Object.values(ServerCapability)
    .filter((capability) => server.serverSupports(version, capability))
    .join(',');
  console.log(`E2e servers: ${versions.length} x Servatrice ${version}`);
}
