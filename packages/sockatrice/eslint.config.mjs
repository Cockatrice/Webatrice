import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import { sharedRules } from '../../scripts/eslint-rules.mjs';
import { boundariesConfig } from './eslint.boundaries.mjs';

export default defineConfig(
  { ignores: ['node_modules/**', 'dist/**', 'coverage/**', 'src/generated/**', 'vendor/**'] },

  js.configs.recommended,

  ...tseslint.configs.recommended,

  ...boundariesConfig,

  {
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
      'no-inline-comments': ['error'],
    },
  },
);
