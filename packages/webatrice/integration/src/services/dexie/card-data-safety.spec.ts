import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { createInstance } from 'i18next';
import ICU from 'i18next-icu';
import { I18nextProvider } from 'react-i18next';

import { cockatriceXmlParser, dexieService, importCustomSetFiles } from '@app/services';

import { cardDatabaseService } from '../../../../src/services/cardDatabase/CardDatabaseService';
import CardDatabaseOverview from '../../../../src/feature-widgets/card-import/CardDatabaseOverview';
import messages from '../../../../src/feature-widgets/card-import/CardDatabaseOverview.i18n.json';
import { createCustomToken, readTokenData } from '../../../../src/feature-widgets/card-import/customTokens';
import { useEditTokens } from '../../../../src/feature-widgets/card-import/useEditTokens';

const xml = (name: string) => `<cockatrice_carddatabase version="4"><cards>
  <card><name>${name}</name><set>CUBE</set></card></cards></cockatrice_carddatabase>`;

beforeEach(async () => {
  vi.useRealTimers();
  await Promise.all([
    dexieService.cards.clear(), dexieService.tokens.clear(), dexieService.sets.clear(),
    dexieService.formats.clear(), dexieService.info.clear(), dexieService.cardSources.clear(),
    dexieService.cardSourcePayloads.clear(), dexieService.setPreferences.clear(), dexieService.cardDataSettings.clear(),
  ]);
});

describe('card data preservation (real Dexie)', () => {
  it.each(['imported', 'already stored'])('keeps %s nested versions out of the database overview', async (kind) => {
    const source = (version: string) => `<cockatrice_carddatabase version="4">
      <info><sourceVersion>${version}</sourceVersion></info>
    </cockatrice_carddatabase>`;
    const mainXml = source('<b>1</b>');
    await cardDatabaseService.addSources([
      { fileName: 'cards.xml', xml: mainXml, origin: 'file' },
      { fileName: 'custom.xml', xml: source('5.2.1'), origin: 'file' },
    ]);
    if (kind === 'already stored') {
      await dexieService.cardSources.update('main', { sourceVersion: { b: { value: '1' } } });
    }
    const stored = await dexieService.cardSources.get('main');
    const i18n = createInstance().use(ICU);
    await i18n.init({ lng: 'en', resources: { en: { translation: messages } } });
    const view = render(createElement(I18nextProvider, { i18n }, createElement(CardDatabaseOverview)));
    try {
      expect(await view.findByText('version 5.2.1')).toBeInTheDocument();
      expect(view.getByRole('row', { name: /cards\.xml/ })).not.toHaveTextContent('version');
    } finally {
      view.unmount();
    }
    expect((await cardDatabaseService.listSources())[0].sourceVersion).toBeUndefined();
    expect(await dexieService.cardSources.get('main')).toEqual(stored);
    expect(await cardDatabaseService.hasSourceXml('main', mainXml)).toBe(true);
  });

  it.each([
    '<html/>',
    '<cockatrice_carddatabase version="2"><cards/></cockatrice_carddatabase>',
    '<cockatrice_carddatabase><cards/></cockatrice_carddatabase>',
    '<cockatrice_carddatabase version="4"><sets><set><name/></set></sets></cockatrice_carddatabase>',
  ])('rejects invalid replacement XML without changing the source or its tables: %s', async (invalid) => {
    await cardDatabaseService.addSources([{ fileName: 'cards.xml', xml: xml('Kept'), origin: 'file' }]);
    const source = await dexieService.cardSources.get('main');
    const payload = await dexieService.cardSourcePayloads.get('main');
    const cards = await dexieService.cards.toArray();
    const sets = await dexieService.sets.toArray();

    await expect(cardDatabaseService.addSources([{ fileName: 'cards.xml', xml: invalid, origin: 'file' }])).rejects.toThrow();

    expect(await dexieService.cardSources.get('main')).toEqual(source);
    expect(await dexieService.cardSourcePayloads.get('main')).toEqual(payload);
    expect(await dexieService.cards.toArray()).toEqual(cards);
    expect(await dexieService.sets.toArray()).toEqual(sets);
    await cardDatabaseService.reload();
    expect(await dexieService.cards.toArray()).toEqual(cards);
  });

  it('skips an unnamed card without discarding the valid replacement records', async () => {
    await cardDatabaseService.addSources([{ fileName: 'cards.xml', xml: xml('Old'), origin: 'file' }]);
    await cardDatabaseService.addSources([{ fileName: 'cards.xml', origin: 'file', xml:
      '<cockatrice_carddatabase version="4"><cards><card><text>Missing name</text></card>'
      + '<card><name>Kept</name><set>CUBE</set></card></cards></cockatrice_carddatabase>',
    }]);
    expect((await dexieService.cards.toArray()).map(card => card.name.value)).toEqual(['Kept']);
  });

  it.each([
    {
      name: 'nested text and multiple colors',
      fields: '<text lang="en"><b>Flying</b></text><prop source="desktop"><colors custom="1">WU</colors><pt>1/1</pt></prop>',
      color: 'w',
      annotation: 'Flying',
    },
    {
      name: 'omitted text and nested properties',
      fields: '<prop><colors><b>U</b></colors><pt base="1">1/1</pt></prop>',
      color: 'u',
      annotation: '',
    },
  ])('keeps $name when editing P/T through save, reload and export', async ({ fields, color, annotation }) => {
    const source = `<cockatrice_carddatabase version="4"><cards><card>
      <name>Spirit</name>${fields}<set num="3">TK</set><token>1</token>
    </card></cards></cockatrice_carddatabase>`;
    await importCustomSetFiles([new File([source], 'TK.xml')]);
    const { result, unmount } = renderHook(() => useEditTokens());
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.select('Spirit'));
    const data = readTokenData(result.current.selected!);
    expect(data).toEqual({ color, annotation, pt: '1/1' });

    await act(() => result.current.updateSelected({ ...data, pt: '2/2' }));

    const expected = cockatriceXmlParser.parseSource(source.replace('1/1', '2/2')).tokens;
    expect(await cardDatabaseService.getCustomTokens()).toEqual(expected);
    expect(cockatriceXmlParser.parseSource(result.current.exportXml()).tokens).toEqual(expected);
    unmount();
    await cardDatabaseService.reload();
    expect(await dexieService.tokens.toArray()).toEqual(expected);
  });

  it('edits and reimports the effective v4 token values with their attributes and unrelated fields', async () => {
    const source = `<cockatrice_carddatabase version="4"><cards><card>
      <name>Spirit</name><text lang="de">Alt</text><text lang="en">A <b style="bold">flying</b> spirit &amp; friend</text>
      <prop source="first"><type><i>Original</i></type></prop>
      <prop source="custom">
        <colors note="first">R</colors><pt>0/1</pt><colors><b>W</b>U</colors>
        <pt base="1"><b>1</b>/1</pt><custom label="kept">X<i n="1">Y</i>Z<i n="2">!</i></custom>
      </prop>
      <localizations><localization lang="fr"><name>Esprit</name></localization></localizations>
      <set num="3">TK</set><related count="2">Wisp</related><token>1</token>
    </card></cards></cockatrice_carddatabase>`;
    const importFile = (contents: string) => importCustomSetFiles([new File([contents], 'TK.xml')]);
    await importFile(source);
    const { result, unmount } = renderHook(() => useEditTokens());
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.select('Spirit'));
    const data = readTokenData(result.current.selected!);
    expect(data).toEqual({ color: 'w', pt: '1/1', annotation: 'A flying spirit & friend' });
    await act(() => result.current.updateSelected({ ...data, pt: '2/2' }));
    const exported = result.current.exportXml();
    unmount();

    await cardDatabaseService.saveCustomTokens([], ['Spirit']);
    expect((await importFile(exported)).imported).toEqual([{ name: 'TK.xml' }]);
    await cardDatabaseService.reload();
    // Inspect the actual download, independently of the importer.
    const doc = new DOMParser().parseFromString(exported, 'application/xml');
    const texts = Array.from(doc.querySelectorAll('card > text'));
    expect(texts.map(el => [el.getAttribute('lang'), el.textContent])).toEqual([
      ['de', 'Alt'], ['en', 'A flying spirit & friend'],
    ]);
    expect(texts[1].querySelector('b[style="bold"]')?.textContent).toBe('flying');
    const blocks = Array.from(doc.querySelectorAll('card > prop'));
    expect(blocks.map(el => el.getAttribute('source'))).toEqual(['first', 'custom']);
    expect(blocks[0].querySelector('type > i')?.textContent).toBe('Original');
    expect(Array.from(blocks[1].children, el => [el.tagName, el.textContent])).toEqual([
      ['colors', 'R'], ['pt', '0/1'], ['colors', 'WU'], ['pt', '2/2'], ['custom', 'XYZ!'],
    ]);
    expect(blocks[1].querySelector('colors[note="first"]')?.textContent).toBe('R');
    expect(blocks[1].querySelector('colors > b')?.textContent).toBe('W');
    expect(blocks[1].querySelector('pt[base="1"]')?.childElementCount).toBe(0);
    const custom = blocks[1].querySelector('custom[label="kept"]')!;
    expect(Array.from(custom.childNodes, node => node.textContent)).toEqual(['X', 'Y', 'Z', '!']);
    expect(Array.from(custom.children, el => el.getAttribute('n'))).toEqual(['1', '2']);

    const expected = {
      name: { value: 'Spirit' }, text: { value: data.annotation, lang: 'en' },
      prop: { source: 'custom', value: {
        colors: { value: 'WU' }, pt: { value: '2/2', base: '1' }, custom: { value: 'XYZ!', label: 'kept' },
      } },
      localizations: { value: { localization: { lang: 'fr', value: { name: { value: 'Esprit' } } } } },
      set: { value: 'TK', num: '3' }, related: { value: 'Wisp', count: '2' }, token: { value: '1' },
    };
    const saved = await cardDatabaseService.getCustomTokens();
    expect(saved).toMatchObject([expected]);
    expect(await dexieService.tokens.get('Spirit')).toEqual(saved[0]);
    const reopened = renderHook(() => useEditTokens());
    await waitFor(() => expect(reopened.result.current.loading).toBe(false));
    expect(reopened.result.current.exportXml()).toBe(exported);
    reopened.unmount();
  });

  it('reloads from saved XML but leaves custom records alone until the original file is imported', async () => {
    const source = (name: string, token = '') => `<cockatrice_carddatabase version="4"><cards><card>
      <name>${name}</name><text>Before <b>middle</b> after</text><set>TK</set>${token}
    </card></cards></cockatrice_carddatabase>`;
    await cardDatabaseService.addSources([{ fileName: 'cards.xml', xml: source('Card'), origin: 'file' }]);
    // The legacy reader still produces the nested record shape used by earlier imports.
    const { tokens: [old] } = cockatriceXmlParser.parseSource(`<cockatrice_tokens><card>
      <name>Spirit</name><text><b>middle</b></text><set>TK</set><token>1</token>
    </card></cockatrice_tokens>`);
    await dexieService.cards.update('Card', { text: old.text });
    await cardDatabaseService.saveCustomTokens([old]);
    await cardDatabaseService.reload();
    expect((await dexieService.cards.get('Card')).text.value).toBe('Before middle after');
    expect(await cardDatabaseService.getCustomTokens()).toEqual([old]);
    expect(await dexieService.tokens.get('Spirit')).toEqual(old);

    const original = new File([source('Spirit', '<token>1</token>')], 'TK.xml');
    expect((await importCustomSetFiles([original])).imported).toEqual([{ name: 'TK.xml', replaced: true }]);
    expect((await dexieService.tokens.get('Spirit')).text.value).toBe('Before middle after');
  });

  it('keeps legacy tokens editable when importing the exported TK.xml again', async () => {
    const source = `<cockatrice_tokens>
      <card><name>Spirit</name><set num="3">TK</set><related count="2">Wisp</related>
        <tablerow>1</tablerow><cipt>1</cipt></card>
      <card><name>Wisp</name><set>TK</set><token origin="custom">1</token></card>
    </cockatrice_tokens>`;
    const file = (contents: string) => new File([contents], 'TK.xml');
    await importCustomSetFiles([file(source)]);
    await cardDatabaseService.reload();
    const { result, unmount } = renderHook(() => useEditTokens());
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.select('Spirit'));
    await act(() => result.current.updateSelected({ color: 'c', pt: '2/2', annotation: '' }));

    const exported = result.current.exportXml();
    const [spirit, wisp] = cockatriceXmlParser.parseSource(source).tokens;
    const edited = { ...spirit, prop: { value: { pt: { value: '2/2' } } } };
    expect(result.current.tokens).toEqual([edited, wisp]);
    unmount();
    expect(await cardDatabaseService.getCustomTokens()).toEqual([edited, wisp]);
    expect(await dexieService.tokens.toArray()).toEqual([edited, wisp]);

    await cardDatabaseService.saveCustomTokens([], ['Spirit', 'Wisp']);
    await importCustomSetFiles([file(exported)]);
    expect(await cardDatabaseService.getCustomTokens()).toEqual([{ ...edited, token: { value: '1' } }, wisp]);
    const doc = new DOMParser().parseFromString(exported, 'application/xml');
    expect(Array.from(doc.querySelectorAll('card:first-child > *'), node => node.tagName))
      .toEqual(['name', 'prop', 'set', 'related', 'token', 'tablerow', 'cipt']);
  });

  it('reports a save error instead of overwriting a text-only property block', async () => {
    const { tokens } = cockatriceXmlParser.parseSource(`
      <cockatrice_tokens><card><name>Spirit</name><prop>custom</prop></card></cockatrice_tokens>
    `);
    await cardDatabaseService.saveCustomTokens(tokens);
    const { result, unmount } = renderHook(() => useEditTokens());
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.select('Spirit'));
    await act(() => result.current.updateSelected({ color: 'u', pt: '2/2', annotation: 'Flying' }));
    expect(result.current.error?.key).toBe('propertyText');
    expect(await cardDatabaseService.getCustomTokens()).toEqual(tokens);

    await act(() => result.current.updateSelected({ color: 'c', pt: '', annotation: 'Flying' }));
    expect(result.current.error).toBeNull();
    expect(await cardDatabaseService.getCustomTokens()).toEqual([{ ...tokens[0], text: { value: 'Flying' } }]);
    unmount();
  });

  it('does not rewrite an unchanged token or recreate one removed while editing', async () => {
    const token = createCustomToken('Spirit');
    await cardDatabaseService.saveCustomTokens([token]);
    const { result, unmount } = renderHook(() => useEditTokens());
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.select('Spirit'));
    await cardDatabaseService.saveCustomTokens([], ['Spirit']);

    await act(() => result.current.updateSelected(readTokenData(token)));
    expect(result.current.error).toBeNull();
    await act(() => result.current.updateSelected({ ...readTokenData(token), pt: '2/2' }));
    expect(result.current.error?.key).toBe('stale');
    expect(result.current.selected).toEqual(token);
    expect(await cardDatabaseService.getCustomTokens()).toEqual([]);
    unmount();
  });

  it('rejects a stale P/T edit after a second editor saves an annotation', async () => {
    const original = createCustomToken('Spirit');
    await cardDatabaseService.saveCustomTokens([original]);
    const first = renderHook(() => useEditTokens());
    const second = renderHook(() => useEditTokens());
    await waitFor(() => {
      expect(first.result.current.loading).toBe(false);
      expect(second.result.current.loading).toBe(false);
    });
    act(() => {
      first.result.current.select('Spirit');
      second.result.current.select('Spirit');
    });
    const data = readTokenData(original);
    await act(() => second.result.current.updateSelected({ ...data, annotation: 'Flying' }));
    await act(() => first.result.current.updateSelected({ ...data, pt: '2/2' }));

    const saved = { ...original, text: { value: 'Flying' } };
    expect(await cardDatabaseService.getCustomTokens()).toEqual([saved]);
    expect(first.result.current.error?.key).toBe('stale');
    expect(first.result.current.selected).toEqual(original);
    first.unmount();
    second.unmount();
    await cardDatabaseService.reload();
    expect(await dexieService.tokens.toArray()).toEqual([saved]);
  });

  it.each(['update', 'remove'])('rejects a stale %s after a reimport changes only a printing attribute', async (action) => {
    const source = (num: string) => `<cockatrice_tokens>
      <card><name>Spirit</name><set num="${num}">TK</set></card>
    </cockatrice_tokens>`;
    const importToken = (num: string) => importCustomSetFiles([new File([source(num)], 'TK.xml')]);
    await importToken('1');
    const { result, unmount } = renderHook(() => useEditTokens());
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.select('Spirit'));
    const original = result.current.selected;
    expect((await importToken('2')).imported).toEqual([{ name: 'TK.xml', replaced: true }]);

    if (action === 'update') {
      await act(() => result.current.updateSelected({ color: 'c', pt: '2/2', annotation: '' }));
    } else {
      await act(() => result.current.removeSelected());
    }

    const expected = cockatriceXmlParser.parseSource(source('2')).tokens;
    expect(await cardDatabaseService.getCustomTokens()).toEqual(expected);
    expect(await dexieService.tokens.toArray()).toEqual(expected);
    expect(result.current.error?.key).toBe('stale');
    expect(result.current.selected).toBe(original);
    unmount();
  });

  it('preserves both concurrent token additions and edits through reload', async () => {
    const spirit = createCustomToken('Spirit');
    const angel = createCustomToken('Angel');
    await Promise.all([
      cardDatabaseService.saveCustomTokens([spirit]),
      cardDatabaseService.saveCustomTokens([angel]),
    ]);
    const editedSpirit = { ...spirit, text: { value: 'Flying' } };
    const editedAngel = { ...angel, text: { value: 'Vigilance' } };
    await Promise.all([
      cardDatabaseService.saveCustomTokens([editedSpirit]),
      cardDatabaseService.saveCustomTokens([editedAngel]),
    ]);
    expect(await cardDatabaseService.getCustomTokens()).toEqual(expect.arrayContaining([editedSpirit, editedAngel]));
    await cardDatabaseService.reload();
    expect(await dexieService.tokens.toArray()).toEqual([editedAngel, editedSpirit]);

    await Promise.all([
      cardDatabaseService.saveCustomTokens([], ['Spirit']),
      cardDatabaseService.saveCustomTokens([{ ...editedAngel, text: { value: 'Updated' } }]),
    ]);
    await cardDatabaseService.reload();
    expect(await dexieService.tokens.toArray()).toEqual([{ ...editedAngel, text: { value: 'Updated' } }]);
  });

  it('allocates distinct source identities for concurrent same-named custom imports', async () => {
    await Promise.all([
      cardDatabaseService.addSources([{ fileName: 'cube.xml', xml: xml('First'), origin: 'file' }]),
      cardDatabaseService.addSources([{ fileName: 'cube.xml', xml: xml('Second'), origin: 'file' }]),
    ]);
    expect((await cardDatabaseService.listSources()).map((source) => source.id)).toEqual(['custom:01:cube.xml', 'custom:02:cube.xml']);
    await cardDatabaseService.reload();
    expect((await dexieService.cards.toArray()).map((card) => card.name.value)).toEqual(['First', 'Second']);
  });

  it('checks new-token names in the same transaction as the insert', async () => {
    const results = await Promise.allSettled([
      cardDatabaseService.saveCustomTokens([createCustomToken('Spirit')], [], 'add'),
      cardDatabaseService.saveCustomTokens([createCustomToken('spirit')], [], 'add'),
    ]);
    expect(results.map(result => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await cardDatabaseService.getCustomTokens()).toHaveLength(1);
  });

  it('preserves concurrent edits from two editors holding the same old snapshot', async () => {
    await cardDatabaseService.saveCustomTokens([createCustomToken('Spirit'), createCustomToken('Angel')]);
    const first = renderHook(() => useEditTokens());
    const second = renderHook(() => useEditTokens());
    await waitFor(() => {
      expect(first.result.current.loading).toBe(false);
      expect(second.result.current.loading).toBe(false);
    });
    act(() => {
      first.result.current.select('Spirit');
      second.result.current.select('Angel');
    });
    await act(async () => {
      await Promise.all([
        first.result.current.updateSelected({ color: 'w', pt: '1/1', annotation: 'Flying' }),
        second.result.current.updateSelected({ color: 'w', pt: '4/4', annotation: 'Vigilance' }),
      ]);
    });
    await cardDatabaseService.reload();
    expect((await dexieService.tokens.get('Spirit')).text.value).toBe('Flying');
    expect((await dexieService.tokens.get('Angel')).text.value).toBe('Vigilance');
    first.unmount();
    second.unmount();
  });
});
