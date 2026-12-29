// Copies desktop Cockatrice's translations of texts that Webatrice words the same way.
//   node scripts/import-desktop-translations.mjs            the commit recorded in desktop-translations/source.json
//   node scripts/import-desktop-translations.mjs master     a newer commit, branch or tag
// It needs the network. Builds and tests only read the files it writes.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { IntlMessageFormat } from 'intl-messageformat';

const PROJECT = 'Cockatrice/Cockatrice';
const FILES = ['cockatrice/translations/cockatrice', 'oracle/translations/oracle'];
const ENDING = /[\s.:…。：]+$/;

export function flatten(catalog, prefix = '') {
  return Object.assign({}, ...Object.entries(catalog).map(([key, value]) =>
    typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : { [`${prefix}${key}`]: value }));
}

// Finished translations only. Plural forms need a count, which Webatrice writes differently.
export function readMessages(xml) {
  const { document } = new JSDOM(xml, { contentType: 'text/xml' }).window;
  return [...document.querySelectorAll('message:not([numerus])')].flatMap((message) => {
    const translation = message.querySelector('translation');
    const text = translation?.textContent.trim();
    return text && !translation.hasAttribute('type')
      ? [{ context: message.parentElement.querySelector('name').textContent, english: message.querySelector('source').textContent, text }]
      : [];
  });
}

// Qt marks a shortcut letter with "&", or "(&F)" where the script has no such letter, and writes "&&" for a real one.
const withoutShortcut = (text) => text.replace(/\s*\(&\w\)/g, '').replace(/&(&?)/g, '$1');
const wording = (text) => withoutShortcut(text).replace(/\s+/g, ' ').trim().replace(ENDING, '');
const sameWording = (text) => wording(text).toLowerCase();
const isUpper = (text) => text[0] !== text[0].toLowerCase();
const isLower = (text) => text[0] !== text[0].toUpperCase();

// Desktop's words with our capital, line breaks and closing punctuation.
export function tidy(text, english, language) {
  const spaced = withoutShortcut(text).replace(/[ \t\r]+/g, ' ').replace(/ ?\n ?/g, english.includes('\n') ? '\n' : ' ');
  const words = spaced.trim().replace(ENDING, '');
  const ending = ENDING.exec(english)?.[0].trim() ?? '';
  const local = { fr: { ':': '\u00a0:' }, yue: { ':': '：', '.': '。' } }[language]?.[ending] ?? ending;
  return (isUpper(english) ? words[0].toLocaleUpperCase(language.replace('_', '-')) + words.slice(1) : words)
    + (ending === '.' && /[?!？！]$/.test(words) ? '' : local);
}

export const matchesKey = (pattern, key) => new RegExp(`^${pattern.replaceAll('.', '\\.').replaceAll('*', '.+')}$`).test(key);

// Several words identical to the English were marked finished on desktop without being translated.
const isCopy = ({ english, text }) => /\s/.test(wording(english)) && sameWording(english) === sameWording(text);

function showsAsWritten(text, language) {
  try {
    return new IntlMessageFormat(text, language.replace('_', '-'), undefined, { ignoreTag: true }).format() === text;
  } catch {
    return false;
  }
}

export function matchTranslations(english, messages, language, rules) {
  const byWording = Map.groupBy(messages.filter((message) => !isCopy(message)), (message) => sameWording(message.english));
  const skipped = [rules.skip, rules.wrongOnDesktop[language] ?? {}].flatMap((reasons) => Object.values(reasons).flat());
  const texts = {};
  const contexts = {};
  const leftOut = { rule: [], conflict: [], lowerCase: [], format: [] };
  for (const [key, ours] of Object.entries(english)) {
    const all = /[{<]/.test(ours) || !wording(ours) ? [] : byWording.get(sameWording(ours)) ?? [];
    const context = Object.entries(rules.context).find(([pattern]) => matchesKey(pattern, key))?.[1];
    const found = context ? all.filter((message) => message.context === context) : all;
    if (!all.length) {
      continue;
    }
    if (!found.length || skipped.some((pattern) => matchesKey(pattern, key))) {
      leftOut.rule.push(key);
    } else if (new Set(found.map(({ text }) => sameWording(text))).size > 1) {
      leftOut.conflict.push(key);
    } else if (isLower(ours) && !found.some((message) => isLower(wording(message.english)))) {
      // Lowering a capital is wrong for German nouns.
      leftOut.lowerCase.push(key);
    } else {
      const best = found.find((message) => wording(message.english) === wording(ours)) ?? found[0];
      const text = tidy(best.text, ours, language);
      if (showsAsWritten(text, language) && text.includes('%') === ours.includes('%')) {
        texts[key] = text;
        contexts[key] = [...new Set(found.map((message) => message.context))];
      } else {
        leftOut.format.push(key);
      }
    }
  }
  return { texts, contexts, leftOut };
}

async function download(url) {
  const response = await fetch(url);
  if (response.status === 404) {
    return undefined;
  }
  if (!response.ok) {
    throw new Error(`${url}: ${response.status}`);
  }
  return response.text();
}

// Writes nothing until every language has been read, so a failed import can't leave a mix of desktop versions.
export async function importTranslations(root, ref, fetchText = download) {
  const directory = path.join(root, 'desktop-translations');
  const read = (file) => JSON.parse(readFileSync(path.join(directory, file), 'utf8'));
  const previous = existsSync(path.join(directory, 'source.json')) ? read('source.json') : { texts: {} };
  const { sha: commit } = JSON.parse(await fetchText(`https://api.github.com/repos/${PROJECT}/commits/${ref ?? previous.commit}`));
  const english = flatten(JSON.parse(readFileSync(path.join(root, 'src/i18n-default.json'), 'utf8')));
  const rules = read('rules.json');
  const imported = {};
  const matched = {};
  const report = [];
  for (const language of readdirSync(path.join(root, 'public/locales')).filter((name) => name !== 'en_US')) {
    const names = FILES.map((file) => `${file}_${language}.ts`);
    const files = await Promise.all(names.map((name) =>
      fetchText(`https://raw.githubusercontent.com/${PROJECT}/${commit}/${name}`)));
    const empty = names.filter((_, index) => files[index]?.trim() === '');
    if (empty.length) {
      throw new Error(`Desktop ${commit} returned an empty ${empty.join(' and ')}. Nothing was changed. Try again.`);
    }
    const missing = names.filter((_, index) => files[index] === undefined);
    if (missing.length && existsSync(path.join(directory, `${language}.json`))) {
      throw new Error(`Desktop ${commit} has no ${missing.join(' or ')}, but ${language} was imported before. `
        + `Nothing was changed. To drop the language, delete desktop-translations/${language}.json first.`);
    }
    if (missing.length === names.length) {
      report.push(`${language}: not on desktop`);
      continue;
    }
    const messages = files.filter((file) => file !== undefined).flatMap(readMessages);
    const { texts, contexts, leftOut } = matchTranslations(english, messages, language, rules);
    imported[language] = texts;
    Object.assign(matched, contexts);
    report.push(`${language}: ${Object.keys(texts).length} texts. Left out: ${Object.entries(leftOut)
      .map(([reason, keys]) => `${keys.length} ${reason}`).join(', ')}`);
  }
  const keys = Object.keys(english).filter((key) => key in matched);
  const source = {
    project: `https://github.com/${PROJECT}`,
    commit,
    license: 'GPL-2.0',
    files: FILES.map((file) => `${file}_<language>.ts`),
    texts: Object.fromEntries(keys.map((key) => [key, english[key]])),
  };
  for (const [name, json] of Object.entries({ ...imported, source })) {
    writeFileSync(path.join(directory, `${name}.json`), `${JSON.stringify(json, null, 2)}\n`);
  }
  const added = keys.filter((key) => previous.texts[key] !== english[key]);
  return [
    ...report,
    `${added.length} new matches. Check that each means the same on desktop, and read the changed translations.`
      + ' List any that are wrong in desktop-translations/rules.json.',
    ...added.map((key) => `  ${key} | ${english[key]} | ${matched[key].join(', ')}`),
  ];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  console.log((await importTranslations(root, process.argv[2])).join('\n'));
}
