// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flatten } from './import-desktop-translations.mjs';
import { incompleteLanguages } from './incomplete-languages.mjs';
import shippedLocalesPlugin, {
  aiLanguages, localeVersion, shippedAiKeys, shippedLocale, shippedLocaleVersions,
} from './shipped-locales.mjs';

describe('shipped locales', () => {
  let root;
  const write = async (file, json) => {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), JSON.stringify(json));
  };
  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'webatrice-locales-'));
    await write('src/i18n-default.json', { Deck: { save: 'Save', open: 'Open deck' }, Help: 'Help' });
    await write('public/locales/fr/translation.json', { Help: 'Aide' });
    await write('public/locales/tok/translation.json', { Help: 'pona' });
    await write('desktop-translations/source.json', { texts: { 'Deck.save': 'Save', 'Deck.open': 'Open deck', 'Help': 'Help' } });
    await write('desktop-translations/fr.json', { 'Deck.save': 'Enregistrer', 'Deck.open': 'Ouvrir le deck', 'Help': 'À l\'aide' });
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it('fills gaps from desktop but keeps our own translations', () => {
    expect(shippedLocale(root, 'fr')).toEqual({ Help: 'Aide', Deck: { save: 'Enregistrer', open: 'Ouvrir le deck' } });
  });

  it('replaces a blank translation, and leaves a language desktop lacks alone', async () => {
    await write('public/locales/fr/translation.json', { Help: ' ' });
    expect(shippedLocale(root, 'fr').Help).toBe('À l\'aide');
    expect(shippedLocale(root, 'tok')).toEqual({ Help: 'pona' });
  });

  it('drops a desktop translation once our English changes or goes', async () => {
    await write('src/i18n-default.json', { Deck: { save: 'Save changes' }, Help: 'Help' });
    expect(shippedLocale(root, 'fr')).toEqual({ Help: 'Aide' });
  });

  it('fills a gap whose name contains a dot, where the app looks for it', async () => {
    await write('src/i18n-default.json', { Keys: { action: { 'game.untapAll': 'Untap all' } } });
    await write('desktop-translations/source.json', { texts: { 'Keys.action.game.untapAll': 'Untap all' } });
    await write('desktop-translations/fr.json', { 'Keys.action.game.untapAll': 'Tout dégager' });
    expect(shippedLocale(root, 'fr').Keys).toEqual({ action: { 'game.untapAll': 'Tout dégager' } });
    expect(incompleteLanguages(root)).toEqual(['tok']);
  });

  describe('with AI translations', () => {
    beforeEach(async () => {
      await write('src/i18n-default.json', { Deck: { save: 'Save', open: 'Open deck' }, Help: 'Help', New: 'New' });
      await write('ai-translations/fr.json', {
        'Help': { english: 'Help', text: 'Aide IA' },
        'Deck.save': { english: 'Save', text: 'Sauver' },
        'New': { english: 'New', text: 'Nouveau' },
      });
    });

    it('uses one only where Transifex and desktop have nothing', () => {
      expect(shippedLocale(root, 'fr')).toEqual({ Help: 'Aide', Deck: { save: 'Enregistrer', open: 'Ouvrir le deck' }, New: 'Nouveau' });
      expect(shippedAiKeys(root, 'fr')).toEqual(['New']);
      expect(shippedAiKeys(root, 'tok')).toEqual([]);
      expect(aiLanguages(root)).toEqual(['fr']);
      expect(incompleteLanguages(root)).toEqual(['tok']);
    });

    it('gives way to a later human translation', async () => {
      await write('public/locales/fr/translation.json', { Help: 'Aide', New: 'Neuf' });
      expect(shippedLocale(root, 'fr').New).toBe('Neuf');
      expect(shippedAiKeys(root, 'fr')).toEqual([]);
      expect(aiLanguages(root)).toEqual([]);
    });

    it('corrects a wrong Transifex text ahead of desktop, until that text or our English changes', async () => {
      const correct = (corrects) => write('ai-translations/fr.json', { Help: { english: 'Help', text: 'Aide IA', corrects } });
      await correct('Aide');
      expect(shippedLocale(root, 'fr').Help).toBe('Aide IA');
      expect(shippedAiKeys(root, 'fr')).toEqual(['Help']);
      await correct('aide');
      expect(shippedLocale(root, 'fr').Help).toBe('Aide');
      await correct('Aide');
      await write('src/i18n-default.json', { Help: 'Get help' });
      expect(shippedLocale(root, 'fr').Help).toBe('Aide');
    });

    it('takes over when the desktop translation goes, and stops when our English changes', async () => {
      await write('desktop-translations/fr.json', { 'Deck.open': 'Ouvrir le deck' });
      expect(shippedLocale(root, 'fr').Deck.save).toBe('Sauver');
      await write('src/i18n-default.json', { Deck: { save: 'Save', open: 'Open deck' }, Help: 'Help', New: 'New deck' });
      expect(shippedLocale(root, 'fr')).not.toHaveProperty('New');
      expect(shippedAiKeys(root, 'fr')).toEqual(['Deck.save']);
    });
  });

  it('counts both sources when it decides which languages are incomplete', async () => {
    expect(incompleteLanguages(root)).toEqual(['tok']);
    await write('src/i18n-default.json', { Deck: { save: 'Save changes', open: 'Open deck' }, Help: 'Help' });
    expect(incompleteLanguages(root)).toEqual(['fr', 'tok']);
  });

  it('gives a language a new version when its shipped text changes, and leaves the others alone', async () => {
    const before = shippedLocaleVersions(root);
    await write('src/i18n-default.json', { Deck: { save: 'Save changes', open: 'Open deck' }, Help: 'Help' });
    const after = shippedLocaleVersions(root);
    expect(after.fr).not.toBe(before.fr);
    expect(after.tok).toBe(before.tok);
  });

  it('ships the same file from a build and the dev server', async () => {
    await write('build/locales/fr/translation.json', {});
    await write('build/locales/tok/translation.json', {});
    const plugin = shippedLocalesPlugin();
    plugin.configResolved({ root });
    await plugin.writeBundle({ dir: path.join(root, 'build') });
    const built = await readFile(path.join(root, 'build/locales/fr/translation.json'), 'utf8');
    expect(JSON.parse(built)).toEqual(shippedLocale(root, 'fr'));
    expect(localeVersion(built)).toBe(shippedLocaleVersions(root).fr);

    let serve;
    plugin.configureServer({ middlewares: { use: (handler) => {
      serve = handler;
    } } });
    const response = { setHeader: vi.fn(), end: vi.fn() };
    const next = vi.fn();
    serve({ url: '/locales/fr/translation.json' }, response, next);
    expect(response.end).toHaveBeenCalledWith(built);
    expect(next).not.toHaveBeenCalled();
    serve({ url: '/locales/xx/translation.json' }, response, next);
    expect(next).toHaveBeenCalledOnce();
  });
});

describe('the translations in this repository', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const texts = (file) => flatten(JSON.parse(readFileSync(path.join(root, file), 'utf8')));
  const english = texts('src/i18n-default.json');
  const { texts: madeFrom } = JSON.parse(readFileSync(path.join(root, 'desktop-translations/source.json'), 'utf8'));
  const languages = readdirSync(path.join(root, 'desktop-translations'))
    .map((file) => path.basename(file, '.json')).filter((name) => !['rules', 'source'].includes(name));

  it.each(languages)('ships every %s text from desktop that our own translators have not covered', (language) => {
    const ours = texts(`public/locales/${language}/translation.json`);
    const current = Object.entries(texts(`desktop-translations/${language}.json`))
      .filter(([key]) => english[key] === madeFrom[key] && !ours[key]?.trim());
    const shipped = flatten(shippedLocale(root, language));
    expect(current.length).toBeGreaterThan(0);
    expect(current.filter(([key, text]) => shipped[key] !== text)).toEqual([]);
  });
});
