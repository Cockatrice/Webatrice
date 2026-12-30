import { createInstance } from 'i18next';

import { cockatriceXmlParser } from '../../services/cardDatabase/CockatriceXmlParser';
import { writeCockatriceXml } from '../../services/cardDatabase/CockatriceXmlWriter';

import {
  applyTokenData,
  buildAddTokenSchema,
  buildTokenDataSchema,
  createCustomToken,
  readTokenData,
} from './customTokens';

const t = await createInstance().init({ lng: 'cimode', resources: {} });

describe('customTokens', () => {
  it('creates a TK token typed Token, like DlgEditTokens::actAddToken', () => {
    expect(createCustomToken('Spirit')).toEqual({
      name: { value: 'Spirit' },
      text: { value: '' },
      prop: { value: { type: { value: 'Token' }, maintype: { value: 'Token' } } },
      set: { value: 'TK' },
      token: { value: '1' },
    });
  });

  it('round-trips color, P/T and annotation through the token record', () => {
    const token = applyTokenData(createCustomToken('Spirit'), { color: 'w', pt: '1/1', annotation: 'Flying' });
    expect(token.prop?.value.colors).toEqual({ value: 'W' });
    expect(token.prop?.value.type).toEqual({ value: 'Token' });
    expect(readTokenData(token)).toEqual({ color: 'w', pt: '1/1', annotation: 'Flying' });
  });

  it('drops colors and P/T when cleared (colorless, no P/T)', () => {
    const colored = applyTokenData(createCustomToken('X'), { color: 'm', pt: '2/2', annotation: '' });
    const cleared = applyTokenData(colored, { color: 'c', pt: '', annotation: '' });
    expect(cleared.prop?.value.colors).toBeUndefined();
    expect(cleared.prop?.value.pt).toBeUndefined();
    expect(readTokenData(cleared).color).toBe('c');
  });

  it('opens a custom token with nested XML using empty fields and colorless defaults', () => {
    const { tokens } = cockatriceXmlParser.parseSource(`
      <cockatrice_tokens><card><name>Spirit</name><text><b>Flying</b></text>
        <prop><colors><b>W</b></colors><pt><b>1/1</b></pt></prop>
      </card></cockatrice_tokens>
    `);
    expect(readTokenData(tokens[0])).toEqual({ color: 'c', pt: '', annotation: '' });
    expect(applyTokenData(tokens[0], readTokenData(tokens[0]))).toBe(tokens[0]);
  });

  it('reads unknown color strings as colorless', () => {
    expect(readTokenData({ name: { value: 'X' }, prop: { value: { colors: { value: 'Q' } } } }).color).toBe('c');
  });

  it.each([
    '<prop><colors><b>G</b></colors><pt><b>5/5</b></pt></prop>',
    '<prop><colors>Q</colors><pt>1/1</pt><pt note="other">2/2</pt></prop>',
    '<prop><colors>W</colors></prop><prop source="custom"><type>Spirit</type></prop>',
    '<prop>custom</prop>',
    '',
  ])('keeps optional properties when editing only the annotation: %s', (properties) => {
    const { tokens: [token] } = cockatriceXmlParser.parseSource(`
      <cockatrice_tokens><card><name>Spirit</name><text lang="en">Flying</text>${properties}</card></cockatrice_tokens>
    `);
    const edited = applyTokenData(token, { ...readTokenData(token), annotation: '' });
    expect(edited).toEqual({ ...token, text: { lang: 'en', value: '' } });
    expect(Object.hasOwn(edited, 'prop')).toBe(Boolean(properties));
    expect(token.text?.value).toBe('Flying');
  });

  it('replaces a nested P/T on request and leaves repeated text and colors intact', () => {
    const { tokens: [token] } = cockatriceXmlParser.parseSource(`
      <cockatrice_tokens><card><name>Spirit</name><text>A</text><text>B</text>
        <prop><colors>W</colors><colors>U</colors><pt><b>1/1</b></pt></prop>
      </card></cockatrice_tokens>
    `);
    const edited = applyTokenData(token, { ...readTokenData(token), pt: '2/2' });
    expect(edited).toEqual({ ...token, prop: { value: { ...token.prop?.value, pt: { value: '2/2' } } } });
    expect(readTokenData(token).pt).toBe('');
  });

  it('edits the last occurrence like desktop without exposing earlier values on clear', () => {
    const { tokens: [token] } = cockatriceXmlParser.parseSource(`
      <cockatrice_tokens><card><name>Spirit</name><text>A</text><text>B</text>
        <prop><pt>1/1</pt></prop><prop><colors>G</colors><colors>U</colors><pt>2/2</pt></prop>
      </card></cockatrice_tokens>
    `);
    expect(readTokenData(token)).toEqual({ color: 'u', pt: '2/2', annotation: 'B' });
    const edited = applyTokenData(token, { color: 'c', pt: '', annotation: 'Flying' });
    expect(edited.text).toEqual([{ value: 'A' }, { value: 'Flying' }]);
    expect(edited.prop).toEqual([
      { value: { pt: { value: '1/1' } } },
      { value: { colors: [{ value: 'G' }, { value: '' }] } },
    ]);
    expect(readTokenData(edited)).toEqual({ color: 'c', pt: '', annotation: 'Flying' });
  });

  it('reads prefixed v4 fields by local name and keeps their bindings when editing P/T', () => {
    const { tokens: [token] } = cockatriceXmlParser.parseSource(`
      <cockatrice_carddatabase version="4" xmlns:x="urn:test"><cards><card>
        <name>Spirit</name><text>Old</text><x:text>A <b>B</b></x:text>
        <prop><colors>G</colors></prop><x:prop><pt>1/1</pt></x:prop>
        <set>TK</set><token>1</token>
      </card></cards></cockatrice_carddatabase>
    `);
    const current = readTokenData(token);
    expect(current).toEqual({ color: 'c', pt: '1/1', annotation: 'A B' });
    const next = { ...current, pt: '2/2' };
    const xml = writeCockatriceXml({ cards: [applyTokenData(token, next)] });
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    expect(doc.getElementsByTagNameNS(null, 'text')[0].textContent).toBe('Old');
    expect(doc.getElementsByTagNameNS(null, 'prop')[0].querySelector('colors')?.textContent).toBe('G');
    const text = doc.getElementsByTagNameNS('urn:test', 'text')[0];
    expect(text.prefix).toBe('x');
    expect(text.firstChild?.textContent).toBe('A ');
    expect(text.querySelector('b')?.textContent).toBe('B');
    const block = doc.getElementsByTagNameNS('urn:test', 'prop')[0];
    expect(block.prefix).toBe('x');
    expect(block.querySelector('pt')?.textContent).toBe('2/2');
    expect(readTokenData(cockatriceXmlParser.parseSource(xml).tokens[0])).toEqual(next);
  });

  it('clears the effective v4 values without reviving an earlier sibling or its markup on export', () => {
    const { tokens: [token] } = cockatriceXmlParser.parseSource(`
      <cockatrice_carddatabase version="4"><cards><card>
        <name>Spirit</name><text>Old</text><text lang="en"><b>Flying</b></text>
        <prop><pt>1/1</pt><colors>W</colors><pt base="2"><b>2</b>/2</pt><colors><b>U</b></colors></prop>
        <set>TK</set><token>1</token>
      </card></cards></cockatrice_carddatabase>
    `);
    const cleared = { color: 'c', pt: '', annotation: '' } as const;
    const edited = applyTokenData(token, cleared);
    const xml = writeCockatriceXml({ cards: [edited] });
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    expect(Array.from(doc.querySelectorAll('prop > *'), node => node.textContent)).toEqual(['1/1', 'W', '', '']);
    expect(doc.querySelector('pt[base="2"]')?.childNodes).toHaveLength(0);
    expect(doc.querySelector('text[lang="en"]')?.childNodes).toHaveLength(0);
    expect(readTokenData(cockatriceXmlParser.parseSource(xml).tokens[0])).toEqual(cleared);
    expect(readTokenData(token)).toEqual({ color: 'u', pt: '2/2', annotation: 'Flying' });
  });

  it.each(['', '<prop/>', '<prop>  </prop>'])('adds properties to an empty token: %s', (properties) => {
    const { tokens: [token] } = cockatriceXmlParser.parseSource(`
      <cockatrice_tokens><card><name>Spirit</name>${properties}</card></cockatrice_tokens>
    `);
    const edited = applyTokenData(token, { color: 'w', pt: '1/1', annotation: '' });
    expect(edited).not.toHaveProperty('text');
    expect(edited).toEqual({
      name: { value: 'Spirit' },
      prop: { value: { colors: { value: 'W' }, pt: { value: '1/1' } } },
    });
  });

  it.each(['', '<text>Flying</text>', '<prop><pt>1/1</pt></prop>'])(
    'inserts missing fields before printings in v4 order, starting with %s',
    (fields) => {
      const { tokens: [token] } = cockatriceXmlParser.parseSource(`
        <cockatrice_carddatabase version="4"><cards><card>
          <name>Spirit</name>${fields}<set num="3">TK</set><token>1</token>
        </card></cards></cockatrice_carddatabase>
      `);
      const edited = applyTokenData(token, { color: 'c', pt: '1/1', annotation: 'Flying' });
      const xml = writeCockatriceXml({ cards: [edited] });
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      expect(Array.from(doc.querySelectorAll('card > *'), node => node.tagName))
        .toEqual(['name', 'text', 'prop', 'set', 'token']);
      expect(cockatriceXmlParser.parseSource(xml).tokens).toEqual([edited]);
    },
  );

  it('validates the new token name and field lengths', () => {
    expect(buildAddTokenSchema(t).safeParse({ name: '  ' }).success).toBe(false);
    expect(buildAddTokenSchema(t).safeParse({ name: 'x'.repeat(256) }).success).toBe(false);
    expect(buildAddTokenSchema(t).safeParse({ name: 'Spirit' }).success).toBe(true);
    expect(buildTokenDataSchema(t).safeParse({ color: 'w', pt: 'x'.repeat(256), annotation: '' }).success).toBe(false);
  });
});
