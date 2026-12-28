import boundaries from 'eslint-plugin-boundaries';

const elements = [
  { type: 'api', pattern: ['src/api/**'] },
  { type: 'react', pattern: ['src/react/**'] },
  { type: 'slice', pattern: ['src/store/**'] },
  { type: 'common', pattern: ['src/common/**'] },
  { type: 'types', pattern: ['src/types/**'] },
  { type: 'integration', pattern: ['src/integration/**'] },
  { type: 'testing', pattern: ['src/testing/**'] },
];

const layer = (type) => type === 'root' ? { file: { categories: 'root' } } : { element: { type } };
const types = (...types) => types.map((type) => ({ to: layer(type) }));

const policies = [
  { from: layer('common'), allow: types('common', 'types') },
  { from: layer('types'), allow: types('types') },
  { from: layer('slice'), allow: types('common', 'types', 'slice') },
  { from: layer('api'), allow: types('common', 'types', 'slice', 'api', 'root') },
  { from: layer('react'), allow: types('common', 'types', 'slice', 'api', 'root') },
  { from: layer('root'), allow: types('common', 'types', 'slice', 'api', 'root') },
  // integration tests compose the whole stack — they're allowed to import from
  // every other layer (and themselves for shared helpers).
  { from: layer('integration'), allow: types('common', 'types', 'slice', 'api', 'react', 'root', 'integration') },
  // testing surface ships state-shape fixtures; reaches into types and the
  // slice-state interfaces it constructs.
  { from: layer('testing'), allow: types('common', 'types', 'slice', 'testing') },
];

export const boundariesConfig = [
  {
    plugins: { boundaries },
    settings: {
      'boundaries/elements': elements,
      'boundaries/files': [{ category: 'root', pattern: 'src/*.ts' }],
      'import/resolver': {
        typescript: {
          alwaysTryTypes: true,
          project: './tsconfig.json',
        },
      },
    },
    rules: {
      'boundaries/dependencies': ['error', {
        default: 'disallow',
        policies,
      }],
    },
  },
  {
    files: ['**/*.spec.*'],
    rules: { 'boundaries/dependencies': 'off' },
  },
];
