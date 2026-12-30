import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import { importX } from 'eslint-plugin-import-x';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import { sharedRules } from '../../scripts/eslint-rules.mjs';
import { boundariesConfig } from './eslint.boundaries.mjs';

export default defineConfig(
  { ignores: ['node_modules/**', 'dist/**', 'coverage/**'] },

  js.configs.recommended,

  ...tseslint.configs.recommended,

  ...boundariesConfig,

  {
    plugins: { 'import-x': importX },
    settings: {
      'import-x/parsers-next': [{ parser: tseslint.parser, extensions: ['.ts', '.tsx', '.mts', '.cts'] }],
      'import-x/resolver-next': [createTypeScriptImportResolver({ alwaysTryTypes: true, project: './tsconfig.json' })],
    },
    languageOptions: {
      ecmaVersion: 2020,
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.es2020,
      },
    },
    rules: {
      ...sharedRules,
      'import-x/no-cycle': ['error', { ignoreExternal: true }],
      'no-inline-comments': ['error'],
    },
  },
);
