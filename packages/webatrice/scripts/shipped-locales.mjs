import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

const readJson = (root, file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const textAt = (catalog, key) => key.split('.').reduce((node, part) => node?.[part], catalog);

function setText(catalog, key, text) {
  const parts = key.split('.');
  const last = parts.pop();
  parts.reduce((node, part) => (node[part] ??= {}), catalog)[last] = text;
}

// Our own translations, with desktop Cockatrice's filling the gaps.
// A desktop translation counts only while our English is still the text it was matched to.
export function shippedLocale(root, language) {
  const locale = readJson(root, `public/locales/${language}/translation.json`);
  const desktopFile = `desktop-translations/${language}.json`;
  if (!existsSync(path.join(root, desktopFile))) {
    return locale;
  }
  const english = readJson(root, 'src/i18n-default.json');
  const { texts } = readJson(root, 'desktop-translations/source.json');
  for (const [key, text] of Object.entries(readJson(root, desktopFile))) {
    if (!textAt(locale, key)?.trim() && textAt(english, key) === texts[key]) {
      setText(locale, key, text);
    }
  }
  return locale;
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
        response.end(JSON.stringify(shippedLocale(config.root, language)));
      });
    },
    // Vite has copied public/ by now, and the service worker reads the result later, in closeBundle.
    async writeBundle({ dir }) {
      const languages = readdirSync(path.join(config.root, 'public/locales'));
      await Promise.all(languages.map((language) => writeFile(
        path.join(dir, `locales/${language}/translation.json`),
        JSON.stringify(shippedLocale(config.root, language)),
      )));
    },
  };
}
