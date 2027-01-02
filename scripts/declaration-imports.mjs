// Run in a library after tsc --emitDeclarationOnly. Native ESM resolution needs
// explicit paths in declarations, including namespace exports and import(".") types.
// Resolve against the declaration tree because tsup bundles the JS into chunks.
// TypeScript names inferred Redux types after the package that declares them. Point
// those at Redux Toolkit, which re-exports them, so that the copy of redux at the
// top of a consumer's node_modules (possibly an older major) never affects our types.
import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { isImportTypeNode, isStringLiteral } from '@typescript/native/ast';
import { API } from '@typescript/native/sync';

const REDUX = new Set(['redux', 'redux-thunk']);
const api = new API();

try {
  for (const file of globSync('dist/**/*.d.ts')) rewriteImports(file);
} finally {
  api.close();
}

function rewriteImports(file) {
  const text = readFileSync(file, 'utf8');
  const edits = [];

  function visit(node) {
    const spec = isImportTypeNode(node) ? node.argument.literal : node.moduleSpecifier;
    if (spec && isStringLiteral(spec) && REDUX.has(spec.text)) {
      edits.push([spec.end - 1 - spec.text.length, spec.end - 1, '@reduxjs/toolkit']);
    } else if (spec && isStringLiteral(spec) && /^\.{1,2}(?:\/|$)/.test(spec.text) && !spec.text.endsWith('.js')) {
      const base = resolve(dirname(file), spec.text);
      const suffix = existsSync(base + '.d.ts') ? '.js' : existsSync(base + '/index.d.ts') ? '/index.js' : null;
      if (!suffix) throw new Error(`Unresolved declaration import ${spec.text} in ${file}`);
      edits.push([spec.end - 1, spec.end - 1, suffix]);
    }
    node.forEachChild(visit);
  }

  const parsed = api.createSourceFile(resolve(file), text);
  try {
    visit(parsed.sourceFile);
  } finally {
    parsed.dispose();
  }
  // Apply from the end so offsets stay valid.
  let output = text;
  for (const [from, to, value] of edits.reverse()) output = output.slice(0, from) + value + output.slice(to);
  if (output !== text) writeFileSync(file, output);
}
