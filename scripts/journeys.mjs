// Runs a few existing browser specs in Chromium against a local Servatrice, for
// quick feedback before pushing. The server stays up between runs. CI still
// runs every spec in all three browsers, so nothing here replaces it.
//
//   node scripts/journeys.mjs smoke            can someone sign in, join a room and play?
//   node scripts/journeys.mjs game decks       the journeys for the areas you changed
//   node scripts/journeys.mjs stop             remove the server and its data. Do this after a
//                                              Servatrice or seed change, which an existing
//                                              database never picks up.
//
//   --browser=webkit    use another browser
//   --server-running    skip starting the server, when the stack from this repository's
//                       test:e2e:up already runs. It needs ports 4748 and 4751 for two
//                       workers, and some account and staff specs query its database.
//
// E2E_WORKERS sets how many specs run at once (default 2, at most 4).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

export const JOURNEYS = {
  smoke: ['app-boots', 'login-join-room', 'game-create-and-play', 'decks'],
  account: ['login-join-room', 'login-credentials', 'account-self-service', 'startup-tab', 'keyboard-only'],
  // Includes a check that holds an idle connection for a minute.
  connection: ['app-boots', 'browser-support', 'connection-drop', 'connection-stability'],
  rooms: ['login-join-room', 'chat-mention-completer', 'user-games-and-private-chat', 'menu-placement', 'keyboard-only'],
  game: [
    'game-create-and-play', 'game-keyboard', 'game-keyboard-cards', 'game-menu', 'card-menus', 'bulk-card-actions',
    'lobby-sideboard-force-start', 'concede-focus', 'spectator',
  ],
  decks: ['decks', 'card-database', 'deck-keyboard', 'deck-sharing'],
  replays: ['replays', 'reports'],
  moderation: ['staff-tools', 'moderation-room-user', 'keyboard-moderation', 'reports'],
};

const AREAS = [
  [/^(features|feature-widgets)\/(login|account|known-hosts)\//, 'account'],
  [/^services\/session\//, 'account'],
  [/^(services\/session\/|features\/server\/Reconnecting|clientOptions\.ts|feature-wrappers\/.*useConnectionState)/, 'connection'],
  [/^(features|feature-widgets)\/(rooms|server|people|player|chat-dock|user-games|game-invite)\//, 'rooms'],
  [/^features\/game\//, 'game'],
  [/^(features|feature-widgets|store)\/shortcuts\//, 'game'],
  [/^(features|services)\/(decks|cards|scryfall|cardDatabase)\//, 'decks'],
  [/^(features|feature-widgets|services)\/(replays|replay-player|replay)\//, 'replays'],
  [/^features\/game\/replay\//, 'replays'],
  [/^(features|feature-widgets|feature-wrappers)\/(moderation|administration|reports|logs|staff)\//, 'moderation'],
];

// Popups and dialogs that nearly every screen opens, and the focus rules under them.
const SHARED_OVERLAYS = new RegExp('^(components/(AnchoredPopover|Menu|FlagPicker)/'
  + '|dialogs/(DialogShell|AlertDialog|ConfirmDialog|PromptDialog)/|hooks/(useDialogFocus|modalStack)\\.)');

// Library code that opens, keeps or ends the connection to a server.
const CONNECTION_CODE = new RegExp('^packages/(sockatrice/src/(WebClient\\.ts|services/|commands/authentication/'
  + '|commands/session/(connect|disconnect|ping)\\.|events/session/(connectionClosed|serverIdentification)\\.'
  + '|utils/(connectionState|terminateSocket|buildWebSocketUrl)\\.)|datatrice/src/store/server/.*connection)');

// The local test server itself. Changes need a fresh database.
export const SERVER_STACK = /^(docker\/servatrice\/|\.env\.e2e$|packages\/webatrice\/\.env\.e2e$)/;

// The journeys worth running for these changed paths. App code outside a known
// area is shared, so it gets the smoke set.
export function journeysFor(paths) {
  const chosen = new Set();
  for (const path of paths) {
    const spec = /^packages\/webatrice\/e2e\/specs\/(.+)\.spec\.ts$/.exec(path)?.[1];
    const source = /^packages\/webatrice\/src\/(.+)$/.exec(path)?.[1];
    if (spec) {
      const area = Object.keys(JOURNEYS).find((name) => name !== 'smoke' && JOURNEYS[name].includes(spec));
      chosen.add(area ?? 'smoke');
    } else if (source && !/\.spec\.tsx?$|(^|\/)__(mocks|test-utils)__\//.test(source)) {
      const areas = AREAS.filter(([pattern]) => pattern.test(source)).map(([, name]) => name);
      (areas.length ? areas : ['smoke']).forEach((name) => chosen.add(name));
      if (SHARED_OVERLAYS.test(source)) {
        chosen.add('account').add('connection').add('rooms');
      }
    } else if (CONNECTION_CODE.test(path) && !path.endsWith('.spec.ts')) {
      chosen.add('smoke').add('connection');
      if (path.includes('/commands/authentication/')) {
        chosen.add('account');
      }
    } else if (SERVER_STACK.test(path)) {
      chosen.add('smoke');
    } else if (/^packages\/((sockatrice|datatrice)\/src|webatrice\/(e2e|public)|webatrice\/index\.html)(\/|$)/.test(path) && !path.endsWith('.spec.ts')) {
      chosen.add('smoke');
    }
  }
  return Object.keys(JOURNEYS).filter((name) => chosen.has(name));
}

export function parseArgs(args) {
  const names = args.filter((arg) => !arg.startsWith('--'));
  const browser = args.find((arg) => arg.startsWith('--browser='))?.slice('--browser='.length) ?? 'chromium';
  const unknown = [
    ...names.filter((name) => name !== 'stop' && !Object.hasOwn(JOURNEYS, name)),
    ...args.filter((arg) => arg.startsWith('--') && arg !== '--server-running' && !arg.startsWith('--browser=')),
    ...(['chromium', 'firefox', 'webkit'].includes(browser) ? [] : [browser]),
  ];
  if (unknown.length || !names.length || (names.includes('stop') && names.length > 1)) {
    return null;
  }
  return {
    stop: names[0] === 'stop',
    browser,
    serverRunning: args.includes('--server-running'),
    specs: [...new Set(names.flatMap((name) => JOURNEYS[name] ?? []))],
  };
}

function run(label, command, args, env = {}) {
  const started = Date.now();
  const { status } = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env }, shell: process.platform === 'win32' });
  console.log(`${status === 0 ? 'PASS' : 'FAIL'} ${((Date.now() - started) / 1000).toFixed(1)}s  ${label}`);
  return status === 0;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!options) {
    console.error(`Usage: node scripts/journeys.mjs <${Object.keys(JOURNEYS).join('|')}>... [--browser=<name>] [--server-running]\n`
      + '       node scripts/journeys.mjs stop');
    return false;
  }
  const app = ['run', '-w', '@cockatrice/webatrice'];
  if (options.stop) {
    return run('stop the server', 'npm', [...app, 'test:e2e:down']);
  }
  // Starting a running server again takes a moment and changes nothing.
  return (options.serverRunning || run('start the server', 'npm', [...app, 'test:e2e:up']))
    && run('build', 'npx', ['turbo', 'run', 'build', '--filter', '@cockatrice/webatrice', '--output-logs=errors-only'])
    // Full file names, so "decks" doesn't match anything else.
    && run(`${options.specs.length} specs in ${options.browser}`, 'npm', [
      ...app, 'test:e2e:run', '--', `--project=${options.browser}`,
      ...options.specs.map((name) => `/specs/${name}\\.spec\\.ts$`),
    ], { E2E_WORKERS: process.env.E2E_WORKERS ?? '2' });
}

if (import.meta.main) {
  process.exitCode = main() ? 0 : 1;
}
