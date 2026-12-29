// @vitest-environment node
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { IntlMessageFormat } from 'intl-messageformat';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { flatten, importTranslations, matchesKey, matchTranslations, readMessages, tidy } from './import-desktop-translations.mjs';

const NO_RULES = { skip: {}, wrongOnDesktop: {}, context: {} };
const message = (english, text, context = 'Menu') => ({ english, text, context });
const match = (english, messages, rules = {}, language = 'fr') =>
  matchTranslations(english, messages, language, { ...NO_RULES, ...rules });

describe('readMessages', () => {
  it('reads finished translations only', () => {
    const entry = (attributes, text, source = 'Save') =>
      `<message><source>${source}</source><translation${attributes}>${text}</translation></message>`;
    expect(readMessages(`<?xml version="1.0"?><!DOCTYPE TS><TS version="2.1"><context><name>Menu</name>
      ${entry('', '&amp;Copier l&apos;adresse', '&amp;Copy address')}
      ${entry(' type="unfinished"', 'Brouillon')}
      ${entry(' type="vanished"', 'Disparu')}
      ${entry(' type="obsolete"', 'Ancien')}
      ${entry('', '')}
      <message numerus="yes"><source>%n card(s)</source><translation><numerusform>%n carte</numerusform></translation></message>
    </context></TS>`)).toEqual([message('&Copy address', '&Copier l\'adresse')]);
  });
});

describe('tidy', () => {
  it.each([
    ['&Enregistrer sous...', 'Save as…', 'fr', 'Enregistrer sous…'],
    ['Suppr&imer', 'Delete', 'fr', 'Supprimer'],
    ['檔案(&F)...', 'File', 'yue', '檔案'],
    ['Recherche && tri', 'Search & sort', 'fr', 'Recherche & tri'],
    ['Nom :', 'Name', 'fr', 'Nom'],
    ['Nom', 'Name:', 'fr', 'Nom\u00a0:'],
    ['名稱：', 'Name:', 'yue', '名稱：'],
    ['bleu', 'Blue', 'fr', 'Bleu'],
    ['Continuer ?', 'Continue.', 'fr', 'Continuer ?'],
    ['Une ligne.\n Une autre.', 'One line. Another.', 'fr', 'Une ligne. Une autre.'],
    ['Une ligne.\n Une autre.', 'One line.\nAnother.', 'fr', 'Une ligne.\nUne autre.'],
  ])('turns "%s" for "%s" (%s) into "%s"', (text, english, language, expected) => {
    expect(tidy(text, english, language)).toBe(expected);
  });
});

describe('matchTranslations', () => {
  it('ignores capitals, shortcut letters, spacing and closing punctuation', () => {
    expect(match({ 'A.saveAs': 'Save as…' }, [message('&Save  As...', 'Enregistrer &sous...')]).texts)
      .toEqual({ 'A.saveAs': 'Enregistrer sous…' });
  });

  it('leaves conflicting translations in English unless a rule names the context', () => {
    const messages = [message('Draw', 'Pioche', 'Phase'), message('Draw', 'Dessiner', 'Paint')];
    const english = { 'Phase.draw': 'Draw' };
    expect(match(english, messages)).toMatchObject({ texts: {}, leftOut: { conflict: ['Phase.draw'] } });
    expect(match(english, messages, { context: { 'Phase.*': 'Phase' } }).texts).toEqual({ 'Phase.draw': 'Pioche' });
  });

  it('obeys rules about meaning in every language, and about mistakes in one', () => {
    const messages = [message('Host', 'Hôte')];
    const english = { 'Game.row.host': 'Host' };
    expect(match(english, messages, { skip: { 'A server address': ['Game.*'] } }).texts).toEqual({});
    expect(match(english, messages, { wrongOnDesktop: { fr: { 'A typo': ['Game.row.host'] } } }).texts).toEqual({});
    expect(match(english, messages, { wrongOnDesktop: { de: { 'A typo': ['Game.row.host'] } } }).texts)
      .toEqual({ 'Game.row.host': 'Hôte' });
  });

  it('leaves out variables, tags and text that would not show as written', () => {
    const texts = { count: '{count} cards', bold: '<b>Cards</b>', cards: 'Cards', hand: 'Hand' };
    expect(match(texts, [message('{count} cards', 'x'), message('<b>Cards</b>', 'x'), message('Cards', '\'{cartes}\''),
      message('Hand', '%Main')]).texts).toEqual({});
  });

  it('leaves out English marked as translated, and capitals where ours are small', () => {
    const messages = [message('New Deck', 'New Deck'), message('Cards', 'Karten')];
    expect(match({ a: 'New deck', b: 'cards' }, messages, {}, 'de').texts).toEqual({});
  });
});

describe('importTranslations', () => {
  let root;
  const write = (file, json) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), JSON.stringify(json));
  };
  const state = () => Object.fromEntries(readdirSync(path.join(root, 'desktop-translations')).sort()
    .map((file) => [file, JSON.parse(readFileSync(path.join(root, 'desktop-translations', file), 'utf8'))]));
  // Desktop at a new commit, where each language says "<language> new" unless told otherwise.
  const desktop = (answers = {}) => async (url) => {
    if (url.includes('/commits/')) {
      return JSON.stringify({ sha: 'new' });
    }
    const [, app, language] = /(cockatrice|oracle)_(\w+)\.ts$/.exec(url);
    const answer = `${app}_${language}` in answers ? answers[`${app}_${language}`] : `${language} new`;
    if (answer instanceof Error) {
      throw answer;
    }
    const save = `<message><source>Save</source><translation>${answer}</translation></message>`;
    return answer?.trim() ? `<TS><context><name>Menu</name>${save}</context></TS>` : answer;
  };
  const gone = (language) => ({ [`cockatrice_${language}`]: undefined, [`oracle_${language}`]: undefined });

  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), 'webatrice-import-'));
    write('src/i18n-default.json', { Deck: { save: 'Save' } });
    ['de', 'en_US', 'fr', 'tok'].forEach((language) => write(`public/locales/${language}/translation.json`, {}));
    write('desktop-translations/rules.json', NO_RULES);
    write('desktop-translations/source.json', { commit: 'old', texts: { 'Deck.save': 'Save' } });
    ['de', 'fr'].forEach((language) => write(`desktop-translations/${language}.json`, { 'Deck.save': `${language} old` }));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('updates every language and the recorded commit together', async () => {
    const report = await importTranslations(root, 'master', desktop(gone('tok')));
    expect(state()).toMatchObject({
      'de.json': { 'Deck.save': 'De new' }, 'fr.json': { 'Deck.save': 'Fr new' }, 'source.json': { commit: 'new' },
    });
    expect(report).toContain('tok: not on desktop');
  });

  it.each([
    ['a later download fails', { ...gone('tok'), cockatrice_fr: new Error('503') }, /503/],
    ['a later file is cut short', { ...gone('tok'), cockatrice_fr: '</translation>' }, /./],
    ['both downloads are empty', { ...gone('tok'), cockatrice_fr: '', oracle_fr: '\n' },
      /returned an empty \S*cockatrice_fr\.ts and \S*oracle_fr\.ts/],
    ['one download is empty', { ...gone('tok'), oracle_fr: '' }, /returned an empty oracle\/translations\/oracle_fr\.ts\./],
    ['a language is gone from desktop', { ...gone('tok'), ...gone('fr') }, /cockatrice_fr\.ts or \S*oracle_fr\.ts, but fr was/],
    ['one of its files is gone', { ...gone('tok'), oracle_fr: undefined }, /has no oracle\/translations\/oracle_fr\.ts, but fr/],
  ])('changes nothing when %s', async (_, answers, message) => {
    const before = state();
    await expect(importTranslations(root, 'master', desktop(answers))).rejects.toThrow(message);
    expect(state()).toEqual(before);
  });
});

describe('the imported translations', () => {
  const read = (file) => JSON.parse(readFileSync(new URL(`../desktop-translations/${file}`, import.meta.url), 'utf8'));
  const files = readdirSync(new URL('../desktop-translations', import.meta.url))
    .filter((file) => !['rules.json', 'source.json'].includes(file));
  const { commit, texts } = read('source.json');

  it('has no rule for a key that is gone', () => {
    const { skip, wrongOnDesktop, context } = read('rules.json');
    const patterns = [skip, ...Object.values(wrongOnDesktop)].flatMap((reasons) => Object.values(reasons).flat())
      .concat(Object.keys(context));
    const keys = Object.keys(flatten(JSON.parse(readFileSync(new URL('../src/i18n-default.json', import.meta.url), 'utf8'))));
    const unmatched = patterns.filter((pattern) => !keys.some((key) => matchesKey(pattern, key)));
    expect(unmatched, `Rename or remove in desktop-translations/rules.json: ${unmatched.join(', ')}`).toEqual([]);
  });

  it('records the desktop commit', () => {
    expect(commit).toMatch(/^[0-9a-f]{40}$/);
    expect(files).not.toHaveLength(0);
  });

  it.each(files)('%s shows every text as written, apostrophes included', (file) => {
    const language = file.replace('.json', '').replace('_', '-');
    for (const [key, text] of Object.entries(read(file))) {
      expect.soft(texts, key).toHaveProperty([key]);
      expect.soft(new IntlMessageFormat(text, language, undefined, { ignoreTag: true }).format(), key).toBe(text);
      expect.soft(text, key).not.toMatch(/&\w|\(&|^\s|\s$/);
    }
  });
});
