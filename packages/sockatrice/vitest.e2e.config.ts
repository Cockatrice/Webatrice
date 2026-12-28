// End-to-end test suite. Specs (e2e/specs/**/*.spec.ts) run against a real
// Servatrice (+ MySQL) stood up via the shared compose at
// docker/servatrice/docker-compose.e2e.yml with the root .env.e2e followed by
// packages/sockatrice/.env.e2e. Tests use `ws` for WebSocket.
// Coverage is disabled — this suite is measured by user-flow coverage, not
// line %.

import { defineConfig } from 'vitest/config';
import viteConfig from './vitest.config.ts';

export default defineConfig({
  ...viteConfig,
  test: {
    ...viteConfig.test,
    setupFiles: ['./e2e/setup/inject-websocket.ts'],
    globalSetup: ['./e2e/setup/global.ts'],
    include: ['e2e/specs/**/*.spec.ts'],
    exclude: ['node_modules', 'dist', 'coverage'],
    // Each file runs in its own fork, one at a time against the shared server.
    fileParallelism: false,
    pool: 'forks',
    testTimeout: 30_000,
    hookTimeout: 150_000,
    coverage: {
      ...viteConfig.test?.coverage,
      enabled: false,
    },
  },
});
