// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addTranslations, findProblem } from './add-ai-translations.mjs';
import { flatten } from './import-desktop-translations.mjs';
import { shippedLocale } from './shipped-locales.mjs';

const cards = '{count, plural, one {# card} other {# cards}}';

describe('findProblem', () => {
  it.each([
    ['Save', 'Enregistrer'],
    ['Same', 'Same'],
    ['{name}\'\'s deck', 'Deck d\'\'{name}'],
    [`${cards} in {zone}`, '{zone} : {count, plural, one {# carte} many {# cartes} other {# cartes}}'],
    ['{count} selected', '{count, plural, one {# choisie} other {# choisies}}'],
    ['<b>{shown}</b> of {count}', '{count, plural, one {<b>{shown}</b> sur #} other {<b>{shown}</b> sur #}}'],
    ['Minimum per <0>site</0>', 'Minimum selon <0>site</0>'],
    ['<1 min', '<1 min'],
    ['{who, select, me {You} other {{name}}}', '{who, select, me {Toi} other {{name}}}'],
    ['Restricted: {level}', '{level, select, vip {Réservé aux VIP} other {Réservé : {level}}}'],
  ])('accepts %j as %j', (english, text) => {
    expect(findProblem(english, text, 'fr')).toBeUndefined();
  });

  it.each([
    [undefined, 'Enregistrer', /not a text in our English/],
    ['Save', ' ', /no translation/],
    ['Save', null, /no translation/],
    [cards, '{count, plural, one {# carte}}', /not valid ICU/],
    ['{name} left', '{name est parti', /not valid ICU/],
    ['{name} left', 'Est parti', /variables \[\], not \[name\]/],
    ['{name} left', '{nom} est parti', /variables \[nom\]/],
    ['{name}\'\'s deck', 'Deck d\'{name}', /write ''/],
    [cards, '{count, plural, one {l\'# carte} other {# cartes}}', /write ''/],
    ['Go to <room>{room}</room>', 'Aller à l\'<room>{room}</room>', /write ''/],
    ['Go to <room>{room}</room>', 'Aller à {room}', /tags \[\]/],
    ['Go to <room>{room}</room>', 'Aller à </room>{room}<room>', /tags/],
    ['{who, select, me {You} other {{name}}}', '{who, select, moi {Toi} other {{name}}}', /select options/],
  ])('refuses %j as %j', (english, text, problem) => {
    expect(findProblem(english, text, 'fr')).toMatch(problem);
  });
});

describe('addTranslations', () => {
  let root;
  const file = 'ai-translations/fr.json';
  const read = async () => JSON.parse(await readFile(path.join(root, file), 'utf8'));
  const write = async (name, json) => {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await writeFile(path.join(root, name), JSON.stringify(json));
  };
  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'webatrice-ai-'));
    await write('src/i18n-default.json', { Deck: { save: 'Save', open: 'Open' }, Keys: { 'game.draw': 'Draw' } });
    await write('public/locales/fr/translation.json', { Deck: { open: 'Ouvrir' } });
    await write('desktop-translations/source.json', { texts: {} });
    await mkdir(path.join(root, 'ai-translations'));
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it('records each translation with its English, in our order, and says which ones players will not see', async () => {
    const report = addTranslations(root, 'fr', { 'Keys.game.draw': 'Piocher', 'Deck.open': 'Ouvre' });
    expect(report.at(-1)).toBe('  Deck.open');
    addTranslations(root, 'fr', { 'Deck.save': 'Enregistrer' });
    expect(Object.entries(await read())).toEqual([
      ['Deck.save', { english: 'Save', text: 'Enregistrer' }],
      ['Deck.open', { english: 'Open', text: 'Ouvre' }],
      ['Keys.game.draw', { english: 'Draw', text: 'Piocher' }],
    ]);
    expect(shippedLocale(root, 'fr')).toEqual({ Deck: { save: 'Enregistrer', open: 'Ouvrir' }, Keys: { 'game.draw': 'Piocher' } });
  });

  it('replaces an earlier translation and drops those whose English has changed', async () => {
    addTranslations(root, 'fr', { 'Deck.save': 'Sauver', 'Keys.game.draw': 'Piocher' });
    await write('src/i18n-default.json', { Deck: { save: 'Save' }, Keys: { 'game.draw': 'Draw a card' } });
    addTranslations(root, 'fr', { 'Deck.save': 'Enregistrer' });
    expect(await read()).toEqual({ 'Deck.save': { english: 'Save', text: 'Enregistrer' } });
  });

  it('corrects a Transifex text only while it still says exactly that', async () => {
    expect(() => addTranslations(root, 'fr', { 'Deck.open': { wrong: 'Ouverte', text: 'Ouvrir un deck' } }))
      .toThrow(/Deck\.open: Transifex now says "Ouvrir", not "Ouverte"/);
    expect(() => addTranslations(root, 'fr', { 'Deck.open': { wrong: 'Ouvrir', text: '' } })).toThrow(/no translation/);

    const report = addTranslations(root, 'fr', { 'Deck.open': { wrong: 'Ouvrir', text: 'Ouvrir un deck' } });
    expect(report.join('\n')).toContain('for 0 of the added entries');
    expect(shippedLocale(root, 'fr').Deck.open).toBe('Ouvrir un deck');
    addTranslations(root, 'fr', { 'Deck.open': 'Ouvrir le deck' });
    expect(shippedLocale(root, 'fr').Deck.open).toBe('Ouvrir le deck');

    await write('public/locales/fr/translation.json', { Deck: { open: 'Ouvrir ce deck' } });
    expect(shippedLocale(root, 'fr').Deck.open).toBe('Ouvrir ce deck');
  });

  it('writes nothing when any entry is refused, or for a language we do not have', () => {
    expect(() => addTranslations(root, 'fr', { 'Deck.save': 'Enregistrer', 'Deck.close': 'Fermer' }))
      .toThrow(/1 of 2 entries were refused:\n {2}Deck\.close: not a text/);
    expect(() => addTranslations(root, 'xx', { 'Deck.save': 'Enregistrer' })).toThrow(/not a language/);
    expect(existsSync(path.join(root, file))).toBe(false);
  });
});

it('keeps every AI translation in this repository usable', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const read = (name) => JSON.parse(readFileSync(path.join(root, name), 'utf8'));
  const english = flatten(read('src/i18n-default.json'));
  const problems = readdirSync(path.join(root, 'ai-translations')).filter((name) => name.endsWith('.json')).flatMap((name) =>
    Object.entries(read(`ai-translations/${name}`))
      .filter(([key, entry]) => entry.english === english[key])
      .map(([key, entry]) => [name, key, findProblem(entry.english, entry.text, path.basename(name, '.json'))])
      .filter(([, , problem]) => problem));
  expect(problems).toEqual([]);
});
