import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import * as espree from 'espree';
import reactHooks from 'eslint-plugin-react-hooks';
import i18next from 'eslint-plugin-i18next';
import untranslatedText from './scripts/i18n-lint.mjs';
import { sharedRules } from '../../scripts/eslint-rules.mjs';
import { boundariesConfig } from './eslint.boundaries.mjs';

const webClientReexports = [
  {
    selector: 'ExportNamedDeclaration[source.value="@cockatrice/datatrice/react"][exportKind!="type"] > ExportSpecifier[exportKind!="type"][local.name=/^(useWebClient|WebClientContext)$/]',
    message: 'Do not forward WebClient access through a barrel; game code must use command ports.',
  },
  {
    selector: 'ExportAllDeclaration[source.value="@cockatrice/datatrice/react"][exportKind!="type"]',
    message: 'Do not forward WebClient access through a barrel; game code must use command ports.',
  },
];

const WEB_CLIENT_IMPORT = {
  name: '@cockatrice/sockatrice',
  importNames: ['WebClient'],
  message: 'UI/store/feature code must use useWebClient() from `@cockatrice/datatrice/react` for runtime WebClient access. For type-only references, use `import type { WebClient } from "@cockatrice/sockatrice"`.',
  allowTypeImports: true,
};

const SCRYFALL_CLIENT_IMPORT = {
  group: ['**/scryfall/client'],
  message: 'The raw Scryfall client bypasses the card catalog\'s cache, session memo and retry cap. '
    + 'Look cards up through the catalog (`lookupCard`, `lookupCards`, …) and build image URLs '
    + 'with the `getScryfallUrl*` builders from `@app/services`.',
};

export default defineConfig(
  // Global ignores
  { ignores: ['node_modules/**', 'build/**'] },

  // Base JS recommended
  js.configs.recommended,

  // TypeScript recommended (sets up parser + plugin)
  ...tseslint.configs.recommended,

  {
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },

  // Enforce module boundaries
  ...boundariesConfig,

  // External boundary: UI/store/feature code must not value-import the
  // WebClient class — runtime access is via `useWebClient()` from
  // `@cockatrice/datatrice/react`. Type-only
  // `import type { WebClient } from '@cockatrice/sockatrice'` is allowed
  // everywhere. Other Sockatrice exports are unrestricted. Integration
  // tests are exempt. Datatrice's WebClientProvider is the sole
  // construction site, and it lives outside this repo.
  //
  // Internal boundary: only the card catalog and the two deck modules that
  // batch their own collection requests (pricing, bracket sources) may use
  // the raw Scryfall client in services/scryfall/client.ts.
  {
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', {
        paths: [WEB_CLIENT_IMPORT],
        patterns: [SCRYFALL_CLIENT_IMPORT],
      }],
    },
  },
  {
    files: ['src/services/cards/catalog/**', 'src/features/decks/pricing.ts', 'src/features/decks/bracketSources.ts'],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', { paths: [WEB_CLIENT_IMPORT] }] },
  },
  { files: ['integration/**'], rules: { '@typescript-eslint/no-restricted-imports': 'off' } },
  { rules: { 'no-restricted-syntax': ['error', ...webClientReexports] } },

  {
    files: ['src/features/game/components/**', 'src/features/game/hooks/**'],
    ignores: [
      'src/features/game/components/ui/GameBoardCell/use*Commands.ts',
      'src/features/game/components/ui/GameBoardCell/useMoveCard.ts',
      'src/features/game/components/ui/GameBoardCell/useGameSay.ts',
      '**/*.spec.ts',
      '**/*.spec.tsx',
      'src/features/game/components/ChatLog/useGameLog.ts',
      'src/features/game/components/PhaseTrack/usePhaseBar.ts',
      'src/features/game/components/arrows/GameArrowOverlay/useGameArrowOverlay.ts',
      'src/features/game/components/context-menus/CardContextMenu/useCardContextMenu.ts',
      'src/features/game/components/context-menus/HandContextMenu/useHandContextMenu.ts',
      'src/features/game/components/context-menus/ZoneContextMenu/useZoneContextMenu.ts',
      'src/features/game/components/lobby/useLobbyDeckView.ts',
      'src/features/game/components/right-sidebar/PlayerList/PlayerList.tsx',
      'src/features/game/hooks/useGameDialogs.ts',
      'src/features/game/hooks/useGameDnd.ts',
      'src/features/game/hooks/useGameInvite.ts',
      'src/features/game/hooks/useGameShortcuts.ts',
      'src/features/game/hooks/usePlaymatSync.ts',
    ],
    rules: {
      'no-restricted-syntax': ['error', ...webClientReexports, ...[
        '@cockatrice/datatrice/react', '@cockatrice/sockatrice',
      ].flatMap((source) => [
        {
          selector: `ImportExpression[source.value="${source}"]`,
          message: 'Game components and hooks must use command ports, not dynamic WebClient imports.',
        },
        {
          selector: `CallExpression[callee.name="require"][arguments.0.value="${source}"]`,
          message: 'Game components and hooks must use command ports, not require WebClient entry points.',
        },
      ])],
      '@typescript-eslint/no-restricted-imports': ['error', {
        paths: [
          {
            name: '@cockatrice/sockatrice',
            importNames: ['WebClient'],
            message: 'UI/store/feature code must use useWebClient() from `@cockatrice/datatrice/react` for runtime WebClient access. For type-only references, use `import type { WebClient } from "@cockatrice/sockatrice"`.',
            allowTypeImports: true,
          },
          {
            name: '@cockatrice/datatrice/react',
            importNames: ['useWebClient', 'WebClientContext'],
            message: 'Game components and hooks send commands through the game\'s command ports (components/ui/GameBoardCell), not the WebClient.',
          },
        ],
      }],
    },
  },

  {
    files: ['e2e/specs/**'],
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', {
        paths: [{
          name: '@playwright/test',
          importNames: ['test'],
          message: 'Import `test` from e2e/fixtures/test.ts, which isolates the network of every browser context.',
        }],
      }],
      'no-restricted-properties': ['error', {
        object: 'browser',
        property: 'newContext',
        message: 'Use the `newContext` fixture from e2e/fixtures/test.ts, which isolates the network of the context.',
      }],
    },
  },
  { files: ['e2e/**'], rules: { 'react-hooks/rules-of-hooks': 'off' } },

  {
    files: ['src/**/*.tsx'],
    ignores: ['src/**/*.spec.tsx', 'src/__test-utils__/**', 'src/**/__mocks__/**'],
    plugins: { i18next },
    rules: {
      'i18next/no-literal-string': ['error', {
        mode: 'jsx-only',
        'jsx-attributes': {
          include: [
            'title',
            'aria-(label|description|roledescription|valuetext|placeholder)',
            'placeholder',
            '.*[lL]abel',
            'helperText',
            'alt',
            'message',
          ],
        },
        'jsx-components': { exclude: ['Trans', 'code'] },
        callees: {
          exclude: [
            'i18n(ext)?',
            't',
            'require',
            'addEventListener',
            'removeEventListener',
            'postMessage',
            'getElementById',
            'dispatch',
            'commit',
            'includes',
            'indexOf',
            'endsWith',
            'startsWith',
            'menuShortcut',
            'isDragging',
            'tags\\.push',
          ],
        },
        'object-properties': { exclude: ['[A-Z_-]+', 'kind', 'type', 'zone', 'index', 'placement', 'align'] },
        words: { exclude: ['[^a-zA-Z]+', 'COCKATRICE', 'Webatrice', 'TCGplayer'] },
        'should-validate-template': true,
      }],
    },
  },

  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/**/*.spec.{ts,tsx}', 'src/**/*.test.{ts,tsx}', 'src/**/*.d.ts',
      'src/__test-utils__/**', 'src/**/__mocks__/**', 'src/setupTests.ts',
    ],
    plugins: { 'local-i18n': { rules: { 'no-untranslated-text': untranslatedText } } },
    rules: { 'local-i18n/no-untranslated-text': 'error' },
  },

  // Project-specific config
  {
    languageOptions: {
      ecmaVersion: 2020,
      sourceType: 'module',
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
      globals: {
        ...globals.browser,
        ...globals.es2020,
      },
    },
    rules: sharedRules,
  },

  {
    files: ['scripts/**'],
    languageOptions: { globals: { ...globals.node } },
  },

  {
    files: ['public/preflight.js'],
    languageOptions: {
      parser: espree,
      ecmaVersion: 5,
      sourceType: 'script',
      parserOptions: { ecmaFeatures: { jsx: false } },
      globals: { ...globals.browser },
    },
    rules: {
      'no-var': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { caughtErrors: 'none' }],
    },
  },
);
