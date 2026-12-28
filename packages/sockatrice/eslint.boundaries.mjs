import boundaries from 'eslint-plugin-boundaries';

const elements = [
  { type: 'generated', pattern: ['src/generated/**'] },
  { type: 'lib', pattern: ['src/**'] },
];

const layer = (type) => ({ element: { type } });

const policies = [
  { from: layer('generated'), allow: [] },
  {
    from: layer('lib'),
    allow: [
      { to: layer('lib') },
      { to: { element: { type: 'generated' }, file: { path: 'src/generated/index.ts' } } },
    ],
  },
];

export const boundariesConfig = [
  {
    plugins: { boundaries },
    settings: {
      'boundaries/elements': elements,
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
