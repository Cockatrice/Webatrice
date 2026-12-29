import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

const readJson = (root, file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const isBlank = (text) => typeof text !== 'string' || !text.trim();

// Our own translations, with desktop Cockatrice's filling the gaps.
// A desktop translation counts only while our English is still the text it was matched to.
export function shippedLocale(root, language) {
  const locale = readJson(root, `public/locales/${language}/translation.json`);
  const desktopFile = `desktop-translations/${language}.json`;
  if (!existsSync(path.join(root, desktopFile))) {
    return locale;
  }
  const { texts } = readJson(root, 'desktop-translations/source.json');
  const desktop = readJson(root, desktopFile);
  // Follows the shape of our English, because some names contain a dot themselves ("game.untapAll").
  const fill = (english, translated, prefix) => {
    for (const [name, value] of Object.entries(english)) {
      const key = prefix + name;
      if (typeof value === 'object') {
        const filled = fill(value, typeof translated[name] === 'object' ? translated[name] : {}, `${key}.`);
        if (Object.keys(filled).length) {
          translated[name] = filled;
        }
      } else if (isBlank(translated[name]) && key in desktop && texts[key] === value) {
        translated[name] = desktop[key];
      }
    }
    return translated;
  };
  return fill(readJson(root, 'src/i18n-default.json'), locale, '');
}

const shippedText = (root, language) => JSON.stringify(shippedLocale(root, language));
const shippedLanguages = (root) => readdirSync(path.join(root, 'public/locales'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();

export const localeVersion = (content) => createHash('sha256').update(content).digest('hex').slice(0, 8);

// The app asks for each language file by this version, and the service worker preloads the same URL.
export function shippedLocaleVersions(root) {
  return Object.fromEntries(shippedLanguages(root).map((language) => [language, localeVersion(shippedText(root, language))]));
}

export default function shippedLocalesPlugin() {
  let config;
  return {
    name: 'webatrice-shipped-locales',
    configResolved(resolved) {
      config = resolved;
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const language = /\/locales\/(\w+)\/translation\.json(?:\?|$)/.exec(request.url)?.[1];
        if (!language || !existsSync(path.join(config.root, `public/locales/${language}/translation.json`))) {
          next();
          return;
        }
        response.setHeader('Content-Type', 'application/json');
        response.end(shippedText(config.root, language));
      });
    },
    // Vite has copied public/ by now, and the service worker reads the result later, in closeBundle.
    async writeBundle({ dir }) {
      await Promise.all(shippedLanguages(config.root).map((language) =>
        writeFile(path.join(dir, `locales/${language}/translation.json`), shippedText(config.root, language))));
    },
  };
}
