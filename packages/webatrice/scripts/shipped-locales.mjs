import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

const readJson = (root, file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const isBlank = (text) => typeof text !== 'string' || !text.trim();

const readOptional = (root, file) => existsSync(path.join(root, file)) ? readJson(root, file) : {};

function desktopTexts(root, language) {
  const desktop = Object.entries(readOptional(root, `desktop-translations/${language}.json`));
  const { texts } = desktop.length ? readJson(root, 'desktop-translations/source.json') : {};
  return Object.fromEntries(desktop.map(([key, text]) => [key, { english: texts[key], text }]));
}

// Our own Transifex translations first, then desktop Cockatrice's, then AI ones.
// A desktop or AI translation counts only while our English is still the text it was made from.
// An AI one can also correct a Transifex text, for as long as that is still exactly the wrong text it names.
function mergeTexts(root, language) {
  const desktop = desktopTexts(root, language);
  const ai = readOptional(root, `ai-translations/${language}.json`);
  const aiKeys = [];
  // Follows the shape of our English, because some names contain a dot themselves ("game.untapAll").
  const fill = (english, translated, prefix) => {
    for (const [name, value] of Object.entries(english)) {
      const key = prefix + name;
      if (typeof value === 'object') {
        const filled = fill(value, typeof translated[name] === 'object' ? translated[name] : {}, `${key}.`);
        if (Object.keys(filled).length) {
          translated[name] = filled;
        }
      } else {
        const sources = isBlank(translated[name]) ? [desktop[key], ai[key]]
          : translated[name] === ai[key]?.corrects ? [ai[key]] : [];
        const found = sources.find((entry) => entry?.english === value);
        if (found) {
          translated[name] = found.text;
        }
        if (found && found === ai[key]) {
          aiKeys.push(key);
        }
      }
    }
    return translated;
  };
  const locale = fill(readJson(root, 'src/i18n-default.json'), readJson(root, `public/locales/${language}/translation.json`), '');
  return { locale, aiKeys };
}

export const shippedLocale = (root, language) => mergeTexts(root, language).locale;
// The texts players see from ai-translations, because nobody has translated them or the translation is wrong.
export const shippedAiKeys = (root, language) => mergeTexts(root, language).aiKeys;

const shippedText = (root, language) => JSON.stringify(shippedLocale(root, language));
const shippedLanguages = (root) => readdirSync(path.join(root, 'public/locales'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();

export const localeVersion = (content) => createHash('sha256').update(content).digest('hex').slice(0, 8);

// The app asks for each language file by this version, and the service worker preloads the same URL.
export function shippedLocaleVersions(root) {
  return Object.fromEntries(shippedLanguages(root).map((language) => [language, localeVersion(shippedText(root, language))]));
}

// The languages whose shipped file has a text from ai-translations.
export const aiLanguages = (root) => shippedLanguages(root).filter((language) => shippedAiKeys(root, language).length > 0);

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
