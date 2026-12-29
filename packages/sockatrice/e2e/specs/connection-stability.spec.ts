// Scope: validates the WebClient protocol layer holds against real Servatrice
// in node — proves keep-alive ping/pong cadence and Servatrice's idle policy
// stay compatible. The runtime here is node + the `ws` package, NOT a real
// browser; this spec does NOT validate browser-environment behavior
// (tab-visibility throttling, page-lifecycle / BFCache, `beforeunload`
// cleanup, browser-native close-code semantics). Those are owned by
// `Webatrice/e2e/specs/connection-stability.spec.ts`, which drives the same
// Servatrice from a real Chromium page.

import { describe, it, expect } from 'vitest';

import { AuthenticationCommands, WebClient } from '../../dist/index.js';
import { WebsocketTypes } from '../../dist/types/index.js';
import { generateUniqueUser, waitForStatus } from '../helpers/e2e-client';

// Servatrice drops a client it has not heard from for 15s, so 40s covers that
// window more than twice.
const SOAK_DURATION_MS = 40_000;
const POLL_INTERVAL_MS = 1_000;
// 40s soak + 25s login wait + slack. The e2e suite's global testTimeout is
// 30s, so this per-test override is required (the fast register-and-login
// spec keeps the default 30s budget).
const TEST_TIMEOUT_MS = 120_000;

describe('connection-stability', () => {
  it(
    'holds a logged-in connection well past the idle limit with no reconnects',
    async () => {
      const user = generateUniqueUser();

      AuthenticationCommands.register({
        host: 'localhost',
        port: '4749',
        userName: user.userName,
        password: user.password,
        email: user.email,
        country: 'us',
        realName: 'E2E Soak',
      });

      await waitForStatus(WebsocketTypes.StatusEnum.LOGGED_IN, 25_000);

      // Poll status across the soak window. Polling — rather than one
      // sleep-then-check — catches a transient RECONNECTING blip that would
      // self-heal before a final check.
      //
      // Keep-alive is asserted *indirectly*: if the client stopped sending
      // pings, Servatrice's max_player_inactivity_time (~15s) would close the
      // connection and flip status away from LOGGED_IN. At the e2e keepalive
      // of 5s, a 40s hold spans ~8 ping/pong cycles, so "stayed LOGGED_IN
      // for the whole window" is itself proof that pings kept flowing.
      // (Protocol-level keep-alive correctness is owned by the unit and
      // integration suites; the client never closes on missed pongs.)
      const samples: WebsocketTypes.StatusEnum[] = [];
      const deadline = Date.now() + SOAK_DURATION_MS;
      while (Date.now() < deadline) {
        samples.push(WebClient.instance.status);
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      }

      expect(samples.length).toBeGreaterThan(0);
      expect([...new Set(samples)]).toEqual([WebsocketTypes.StatusEnum.LOGGED_IN]);
      expect(samples).not.toContain(WebsocketTypes.StatusEnum.RECONNECTING);
      expect(samples).not.toContain(WebsocketTypes.StatusEnum.DISCONNECTED);
      expect(samples).not.toContain(WebsocketTypes.StatusEnum.DISCONNECTING);
      expect(WebClient.instance.status).toBe(WebsocketTypes.StatusEnum.LOGGED_IN);
    },
    TEST_TIMEOUT_MS,
  );
});
