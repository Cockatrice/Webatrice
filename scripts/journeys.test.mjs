import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import test from 'node:test';
import { JOURNEYS, journeysFor, parseArgs } from './journeys.mjs';

const files = readdirSync(new URL('../packages/webatrice/e2e/specs', import.meta.url))
  .filter((name) => name.endsWith('.spec.ts')).map((name) => name.slice(0, -'.spec.ts'.length));

test('every browser spec belongs to an area, and every listed spec exists', () => {
  const { smoke, ...areas } = JOURNEYS;
  assert.deepEqual([...new Set(Object.values(areas).flat())].sort(), files.sort());
  assert.deepEqual(smoke.filter((name) => !files.includes(name)), []);
});

test('changed app code maps to its journeys', () => {
  const src = 'packages/webatrice/src/';
  for (const [path, expected] of [
    [`${src}features/login/Login.tsx`, ['account']],
    [`${src}features/rooms/Room.tsx`, ['rooms']],
    [`${src}features/game/Game.tsx`, ['game']],
    [`${src}features/game/replay/GameReplay.tsx`, ['game', 'replays']],
    [`${src}services/scryfall/client.ts`, ['decks']],
    [`${src}features/reports/ReportQueue.tsx`, ['moderation']],
    [`${src}components/Modal.tsx`, ['smoke']],
    ...[
      'components/AnchoredPopover/placement.ts', 'components/Menu/Menu.tsx', 'components/FlagPicker/FlagPicker.tsx',
      'dialogs/DialogShell/DialogShell.tsx', 'dialogs/AlertDialog/AlertDialog.tsx', 'dialogs/ConfirmDialog/ConfirmDialog.tsx',
      'dialogs/PromptDialog/usePromptDialog.ts', 'hooks/useDialogFocus.ts', 'hooks/modalStack.ts',
    ].map((path) => [`${src}${path}`, ['smoke', 'account', 'connection', 'rooms']]),
    [`${src}dialogs/DialogShell/DialogShell.spec.tsx`, []],
    [`${src}dialogs/DebugLogDialog/DebugLogDialog.tsx`, ['smoke']],
    ['packages/sockatrice/src/index.ts', ['smoke']],
    ['packages/sockatrice/src/services/WebSocketService.ts', ['smoke', 'connection']],
    ['packages/sockatrice/src/services/WebSocketService.spec.ts', []],
    ['packages/sockatrice/src/WebClient.ts', ['smoke', 'connection']],
    ['packages/sockatrice/src/commands/authentication/disconnect.ts', ['smoke', 'account', 'connection']],
    ['packages/sockatrice/src/commands/session/ping.ts', ['smoke', 'connection']],
    ['packages/sockatrice/src/commands/session/deckList.ts', ['smoke']],
    ['packages/sockatrice/src/events/session/connectionClosed.ts', ['smoke', 'connection']],
    ['packages/sockatrice/src/utils/terminateSocket.ts', ['smoke', 'connection']],
    [`${src}clientOptions.ts`, ['connection']],
    [`${src}feature-wrappers/layout/hooks/useConnectionState.ts`, ['connection']],
    ['docker/servatrice/judge-seed.sql', ['smoke']],
    ['.env.e2e', ['smoke']],
    ['packages/datatrice/src/store/server/server.reducer.connection.ts', ['smoke', 'connection']],
    [`${src}features/server/ReconnectingHome.tsx`, ['connection', 'rooms']],
    [`${src}store/shortcuts/index.ts`, ['game']],
    [`${src}services/session/index.ts`, ['account', 'connection']],
    [`${src}feature-widgets/shortcuts/index.ts`, ['game']],
    ['packages/webatrice/e2e/specs/spectator.spec.ts', ['game']],
    ['packages/webatrice/e2e/fixtures/flows.ts', ['smoke']],
    [`${src}features/game/Game.spec.tsx`, []],
    ['README.md', []],
  ]) {
    assert.deepEqual(journeysFor([path]), expected, path);
  }
});

test('arguments pick each spec once and reject unknown names', () => {
  assert.deepEqual(parseArgs(['smoke']), { stop: false, browser: 'chromium', serverRunning: false, specs: JOURNEYS.smoke });
  const both = parseArgs(['smoke', 'decks', '--browser=webkit', '--server-running']);
  assert.equal(both.specs.filter((name) => name === 'decks').length, 1);
  assert.equal(both.browser, 'webkit');
  assert.equal(both.serverRunning, true);
  assert.equal(parseArgs(['stop']).stop, true);
  for (const bad of [[], ['nope'], ['toString'], ['smoke', '--browser=ie'], ['smoke', '--wat'], ['stop', 'smoke']]) {
    assert.equal(parseArgs(bad), null, bad.join(' '));
  }
});
