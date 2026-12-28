// Run in a library after tsc --emitDeclarationOnly. Native ESM resolution needs
// explicit paths in declarations, including namespace exports and import(".") types.
// Resolve against the declaration tree because tsup bundles the JS into chunks.
import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';

for (const file of globSync('dist/**/*.d.ts')) {
  const text = readFileSync(file, 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
  const edits = [];

  function visit(node) {
    const spec = ts.isImportTypeNode(node) ? node.argument.literal : node.moduleSpecifier;
    if (spec && ts.isStringLiteral(spec) && /^\.{1,2}(?:\/|$)/.test(spec.text) && !spec.text.endsWith('.js')) {
      const base = resolve(dirname(file), spec.text);
      const suffix = existsSync(base + '.d.ts') ? '.js' : existsSync(base + '/index.d.ts') ? '/index.js' : null;
      if (!suffix) throw new Error(`Unresolved declaration import ${spec.text} in ${file}`);
      edits.push([spec.end - 1, suffix]);
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
  // Insert before each closing quote, from the end so offsets stay valid.
  let output = text;
  for (const [at, suffix] of edits.reverse()) output = output.slice(0, at) + suffix + output.slice(at);
  if (output !== text) writeFileSync(file, output);
}
