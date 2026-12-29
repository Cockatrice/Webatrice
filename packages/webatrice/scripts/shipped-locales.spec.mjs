// @vitest-environment node
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { incompleteLanguages } from './incomplete-languages.mjs';
import shippedLocalesPlugin, { localeVersion, shippedLocale, shippedLocaleVersions } from './shipped-locales.mjs';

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
