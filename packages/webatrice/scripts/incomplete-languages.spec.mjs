// @vitest-environment node
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { incompleteLanguages } from './incomplete-languages.mjs';

const english = { Login: { title: 'Sign in', action: { ok: 'OK' } }, Rooms: { title: 'Rooms' } };
const german = { Login: { title: 'Anmelden', action: { ok: 'OK' } }, Rooms: { title: 'Räume' } };

describe('incompleteLanguages', () => {
  let root;
  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'webatrice-languages-'));
    await mkdir(path.join(root, 'src'));
    await writeFile(path.join(root, 'src/i18n-default.json'), JSON.stringify(english));
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  const ship = async (language, texts) => {
    const directory = path.join(root, 'public/locales', language);
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, 'translation.json'), JSON.stringify(texts));
  };

  it('accepts a file with every text, even where a translation matches the English', async () => {
    await ship('de', german);
    expect(incompleteLanguages(root)).toEqual([]);
  });

  it.each([
    ['a missing text', { ...german, Login: { title: 'Anmelden', action: {} } }],
    ['a missing group', { Login: german.Login }],
    ['an empty text', { ...german, Rooms: { title: '' } }],
    ['a blank text', { ...german, Rooms: { title: ' ' } }],
    ['no texts', {}],
  ])('reports a file with %s', async (_, texts) => {
    await ship('de', german);
    await ship('fr', texts);
    expect(incompleteLanguages(root)).toEqual(['fr']);
  });

  it('follows the files as English gains a text and the translation catches up', async () => {
    await ship('de', german);
    await writeFile(path.join(root, 'src/i18n-default.json'), JSON.stringify({ ...english, Decks: { title: 'Decks' } }));
    expect(incompleteLanguages(root)).toEqual(['de']);
    await ship('de', { ...german, Decks: { title: 'Decks' } });
    expect(incompleteLanguages(root)).toEqual([]);
  });

  it('ignores texts the app no longer uses', async () => {
    await ship('de', { ...german, Old: { title: 'Alt' } });
    expect(incompleteLanguages(root)).toEqual([]);
  });

  it('never reports English, whose own file is not what players see', async () => {
    await ship('en_US', {});
    expect(incompleteLanguages(root)).toEqual([]);
  });
});
