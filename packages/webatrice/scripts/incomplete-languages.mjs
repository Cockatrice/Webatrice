import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

function hasEveryText(english, translated) {
  if (typeof english === 'object') {
    return Object.entries(english).every(([key, value]) => hasEveryText(value, translated?.[key]));
  }
  return typeof translated === 'string' && translated.trim() !== '';
}

// The languages whose file lacks any English text, so the app shows that text in English.
// English itself is bundled whole from i18n-default.json. Its file in public/locales isn't what players see.
export function incompleteLanguages(root) {
  const read = (file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
  const english = read('src/i18n-default.json');
  return readdirSync(path.join(root, 'public/locales'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'en_US')
    .map((entry) => entry.name)
    .filter((language) => !hasEveryText(english, read(`public/locales/${language}/translation.json`)))
    .sort();
}
