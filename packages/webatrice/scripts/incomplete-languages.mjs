import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { shippedLocale } from './shipped-locales.mjs';

function hasEveryText(english, translated) {
  if (typeof english === 'object') {
    return Object.entries(english).every(([key, value]) => hasEveryText(value, translated?.[key]));
  }
  return typeof translated === 'string' && translated.trim() !== '';
}

// The languages whose shipped file lacks a translation of any text, so the app shows that text in English.
// English itself is bundled whole from i18n-default.json. Its file in public/locales isn't what players see.
export function incompleteLanguages(root) {
  const english = JSON.parse(readFileSync(path.join(root, 'src/i18n-default.json'), 'utf8'));
  return readdirSync(path.join(root, 'public/locales'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'en_US')
    .map((entry) => entry.name)
    .filter((language) => !hasEveryText(english, shippedLocale(root, language)))
    .sort();
}
