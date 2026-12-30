// Run in a library after tsc --emitDeclarationOnly. Native ESM resolution needs
// explicit paths in declarations, including namespace exports and import(".") types.
// Resolve against the declaration tree because tsup bundles the JS into chunks.
import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { isImportTypeNode, isStringLiteral } from '@typescript/native/ast';
import { API } from '@typescript/native/sync';

const api = new API();

try {
  for (const file of globSync('dist/**/*.d.ts')) addExtensions(file);
} finally {
  api.close();
}

function addExtensions(file) {
  const text = readFileSync(file, 'utf8');
  const edits = [];

  function visit(node) {
    const spec = isImportTypeNode(node) ? node.argument.literal : node.moduleSpecifier;
    if (spec && isStringLiteral(spec) && /^\.{1,2}(?:\/|$)/.test(spec.text) && !spec.text.endsWith('.js')) {
      const base = resolve(dirname(file), spec.text);
      const suffix = existsSync(base + '.d.ts') ? '.js' : existsSync(base + '/index.d.ts') ? '/index.js' : null;
      if (!suffix) throw new Error(`Unresolved declaration import ${spec.text} in ${file}`);
      edits.push([spec.end - 1, suffix]);
    }
    node.forEachChild(visit);
  }

  const parsed = api.createSourceFile(resolve(file), text);
  try {
    visit(parsed.sourceFile);
  } finally {
    parsed.dispose();
  }
  // Insert before each closing quote, from the end so offsets stay valid.
  let output = text;
  for (const [at, suffix] of edits.reverse()) output = output.slice(0, at) + suffix + output.slice(at);
  if (output !== text) writeFileSync(file, output);
}
