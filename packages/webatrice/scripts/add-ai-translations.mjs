// Adds a batch of AI translations to ai-translations/<language>.json. See the README there.
//   node scripts/add-ai-translations.mjs fr batch.json
// The batch is flat JSON, from key to translation, or to { wrong, text } to correct a Transifex text.
// If any entry is refused, nothing is written.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IntlMessageFormat } from 'intl-messageformat';
import { flatten } from './import-desktop-translations.mjs';
import { shippedAiKeys } from './shipped-locales.mjs';

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

// The variables of a message, and the options of each select, which the code picks by name.
function variables(message, language) {
  const names = new Set();
  const choices = new Set();
  const visit = (elements) => {
    for (const { value, options, pluralType } of elements.filter((element) => 'value' in element && element.type !== 0)) {
      names.add(value);
      if (options && !pluralType) {
        choices.add(`${value}: ${Object.keys(options).sort().join(' ')}`);
      }
      Object.values(options ?? {}).forEach((option) => visit(option.value));
    }
  };
  visit(new IntlMessageFormat(message, language.replace('_', '-'), undefined, { ignoreTag: true }).getAst());
  return { names, choices };
}

const tagsIn = (message) => message.match(/<\/?\w+>/g) ?? [];

function tagsAreClosed(message) {
  const open = [];
  return tagsIn(message).every((tag) => tag[1] === '/' ? open.pop() === tag.replace('/', '') : open.push(tag)) && !open.length;
}

const sameItems = (a, b) => new Set(a).symmetricDifference(new Set(b)).size === 0;

export function findProblem(english, text, language) {
  if (english === undefined) {
    return 'not a text in our English';
  }
  if (typeof text !== 'string' || !text.trim()) {
    return 'no translation';
  }
  // A single apostrophe there makes ICU show the variable or tag as plain text.
  if (/(?<!')(?:'')*'(?!')(?=[{}<>#])/.test(text)) {
    return 'write \'\' for an apostrophe right before {, }, <, > or #';
  }
  let ours;
  let theirs;
  try {
    ours = variables(english, 'en');
    theirs = variables(text, language);
  } catch (error) {
    return `not valid ICU (${error.message})`;
  }
  if (!sameItems(ours.names, theirs.names)) {
    return `has the variables [${[...theirs.names]}], not [${[...ours.names]}]`;
  }
  // A translation may add a select, for example to translate a word the English shows as it came.
  if (!ours.choices.isSubsetOf(theirs.choices)) {
    return `has the select options [${[...theirs.choices]}], not [${[...ours.choices]}]`;
  }
  if (!sameItems(tagsIn(english), tagsIn(text)) || !tagsAreClosed(text)) {
    return `has the tags [${tagsIn(text)}], not [${tagsIn(english)}]`;
  }
  return undefined;
}

export function addTranslations(root, language, batch) {
  if (language === 'en_US' || !existsSync(path.join(root, `public/locales/${language}/translation.json`))) {
    throw new Error(`"${language}" is not a language we translate to.`);
  }
  const english = flatten(readJson(path.join(root, 'src/i18n-default.json')));
  const transifex = flatten(readJson(path.join(root, `public/locales/${language}/translation.json`)));
  const entries = Object.entries(batch).map(([key, value]) => [key, typeof value === 'object' && value ? value : { text: value }]);
  const problems = entries.flatMap(([key, { text, wrong }]) => {
    const problem = findProblem(english[key], text, language)
      ?? (wrong !== undefined && wrong !== transifex[key] ? `Transifex now says "${transifex[key] ?? ''}", not "${wrong}"` : undefined);
    return problem ? [`  ${key}: ${problem}`] : [];
  });
  if (problems.length) {
    throw new Error(`Nothing was added. ${problems.length} of ${entries.length} entries were refused:\n${problems.join('\n')}`);
  }
  const file = path.join(root, `ai-translations/${language}.json`);
  const previous = existsSync(file) ? readJson(file) : {};
  const added = Object.fromEntries(entries.map(([key, { text, wrong }]) => {
    const corrects = wrong ?? previous[key]?.corrects;
    return [key, { english: english[key], text, ...(corrects && { corrects }) }];
  }));
  const all = { ...previous, ...added };
  const current = Object.keys(english).filter((key) => all[key]?.english === english[key]);
  writeFileSync(file, `${JSON.stringify(Object.fromEntries(current.map((key) => [key, all[key]])), null, 2)}\n`);

  const shown = new Set(shippedAiKeys(root, language));
  const waiting = Object.keys(batch).filter((key) => !shown.has(key));
  return [
    `${language}: added ${entries.length}, ${current.length} in total.`,
    `Dropped ${Object.keys(all).length - current.length} old entries whose English has changed or gone.`,
    `Players see Transifex's or desktop's translation instead for ${waiting.length} of the added entries.`,
    ...waiting.map((key) => `  ${key}`),
  ];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [language, batch] = process.argv.slice(2);
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  try {
    console.log(addTranslations(root, language, readJson(batch)).join('\n'));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
