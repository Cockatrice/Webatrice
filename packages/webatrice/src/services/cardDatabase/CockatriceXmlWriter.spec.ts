import type { Card, Token } from '../dexie/types';

import { cockatriceXmlParser, xmlText } from './CockatriceXmlParser';
import { writeCockatriceXml } from './CockatriceXmlWriter';

describe('writeCockatriceXml', () => {
  const token: Token = {
    name: { value: 'Spirit & Friend' },
    text: { value: 'Flying' },
    prop: { value: { colors: { value: 'W' }, pt: { value: '1/1' }, type: { value: 'Token Creature — Spirit' } } },
    set: { value: 'TK', picurl: 'https://img.example/spirit.jpg' },
    token: { value: '1' },
  };

  it('writes a v4 database the parser reads back', () => {
    const xml = writeCockatriceXml({
      sets: [{ name: { value: 'TK' }, longname: { value: 'Dummy set containing tokens' } }],
      cards: [token],
    });

    const parsed = cockatriceXmlParser.parse(xml);
    expect(parsed.sets?.[0].name.value).toBe('TK');
    expect(parsed.tokens).toHaveLength(1);
    const [read] = parsed.tokens!;
    expect(read).toEqual(token);
    expect(read.prop?.value.pt).toEqual({ value: '1/1' });
    expect(read.set).toEqual({ value: 'TK', picurl: 'https://img.example/spirit.jpg' });
  });

  it('still exports repeated and nested fields from older records without changing them', () => {
    const card: Card = {
      name: { value: 'Summoner' },
      prop: { value: {
        type: [{ value: 'Creature' }, { value: 'Wizard' }],
        pt: { value: { power: { value: '1' } } },
        colors: { value: ' U ' },
      } },
      set: { value: 'TK' },
    };

    const xml = writeCockatriceXml({ cards: [card] });
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    expect(cockatriceXmlParser.parseElement(doc.querySelector('card')!)).toEqual(card);
    expect(xmlText(card.prop?.value.type)).toBeUndefined();
    expect(xmlText(card.prop?.value.pt)).toBeUndefined();
    expect(xmlText(card.prop?.value.colors)).toBe(' U ');
    const [read] = cockatriceXmlParser.parseSource(xml).cards;
    expect(xmlText(read.prop?.value.type)).toBe('Wizard');
    expect(xmlText(read.prop?.value.pt)).toBe('1');
  });

  it('keeps attributes named value separate from the v4 property text they describe', () => {
    const { cards } = cockatriceXmlParser.parseSource(`
      <cockatrice_carddatabase version="4"><cards><card>
        <name>Summoner</name><text value="label">A <b>spell</b></text>
        <prop value="source"><custom value="A &amp; B">X<b>Y</b>Z</custom></prop>
      </card></cards></cockatrice_carddatabase>
    `);
    expect(cards[0].text?.value).toBe('A spell');
    expect(xmlText(cards[0].prop?.value.custom)).toBe('XYZ');
    const xml = writeCockatriceXml({ cards });
    expect(xml).toContain('<text value="label">A <b>spell</b></text>');
    expect(xml).toContain('<prop value="source">');
    expect(xml).toContain('<custom value="A &amp; B">X<b>Y</b>Z</custom>');
    expect(cockatriceXmlParser.parseSource(xml).cards).toEqual(cards);
  });

  it('preserves whitespace and literal markup in mixed text without interpreting it as elements', () => {
    const { cards } = cockatriceXmlParser.parseSource(`
      <cockatrice_carddatabase version="4"><cards><card><name>Example</name>
        <prop><custom> &lt;a&gt;&#13;<i label="A&#10;B&#9;C">A&#13;B</i><![CDATA[<&>]]> </custom></prop>
      </card></cards></cockatrice_carddatabase>
    `);
    const doc = new DOMParser().parseFromString(writeCockatriceXml({ cards }), 'application/xml');
    const field = doc.querySelector('prop > custom')!;
    expect(field.textContent).toBe(' <a>\rA\rB<&> ');
    expect(field.children).toHaveLength(1);
    expect(field.querySelector('i')?.getAttribute('label')).toBe('A\nB\tC');
  });

  it('keeps the inherited default namespace of v4 fields and respects a nested namespace reset', () => {
    const { cards } = cockatriceXmlParser.parseSource(`
      <cockatrice_carddatabase version="4" xmlns="urn:cards"><cards><card>
        <name>Example</name><text>A <b xmlns="">spell</b></text>
        <prop><type>Instant</type><custom xmlns=""><i>extra</i></custom></prop>
      </card></cards></cockatrice_carddatabase>
    `);
    const xml = writeCockatriceXml({ cards });
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const text = doc.getElementsByTagNameNS('urn:cards', 'text')[0];
    expect(text.getElementsByTagNameNS(null, 'b')[0].textContent).toBe('spell');
    const block = doc.getElementsByTagNameNS('urn:cards', 'prop')[0];
    expect(block.getElementsByTagNameNS('urn:cards', 'type')[0].textContent).toBe('Instant');
    const custom = block.getElementsByTagNameNS(null, 'custom')[0];
    expect(custom.getElementsByTagNameNS(null, 'i')[0].textContent).toBe('extra');
    const [read] = cockatriceXmlParser.parseSource(xml).cards;
    expect(read.text?.value).toBe('A spell');
    expect(xmlText(read.prop?.value.type)).toBe('Instant');
  });

  it('keeps the namespaces of property elements and attributes declared on an ancestor', () => {
    const { cards } = cockatriceXmlParser.parseSource(`
      <cockatrice_carddatabase version="4" xmlns:x="urn:test" xmlns:y="urn:attr"><cards><card>
        <name>Example</name><prop><type>Old</type><x:type y:source="custom">A <x:b>spell</x:b></x:type></prop>
      </card></cards></cockatrice_carddatabase>
    `);
    const doc = new DOMParser().parseFromString(writeCockatriceXml({ cards }), 'application/xml');
    const field = doc.getElementsByTagNameNS('urn:test', 'type')[0];
    expect(field.getAttributeNS('urn:attr', 'source')).toBe('custom');
    expect(field.getElementsByTagNameNS('urn:test', 'b')[0].textContent).toBe('spell');
    expect(xmlText(cards[0].prop?.value.type)).toBe('A spell');
  });

  it('round-trips single and repeated relations in both directions without requiring a printing', () => {
    const card: Card = {
      name: { value: 'Summoner' },
      prop: { value: { 'custom-rule': { value: 'local' } }, source: 'editor' },
      related: [{ value: 'Spirit & Friend', count: '2' }, { value: 'Clue', persistent: '1' }],
      'reverse-related': { value: 'Source', exclude: 'exclude' },
    };
    const spirit: Token = {
      ...token,
      related: { value: 'Companion', attach: 'transform' },
      'reverse-related': [{ value: 'Summoner' }, { value: 'Other', custom: 'A&B' }],
    };
    const xml = writeCockatriceXml({ cards: [card, spirit] });
    expect(xml).toContain('<reverse-related custom="A&amp;B">Other</reverse-related>');
    expect(cockatriceXmlParser.parse(xml)).toEqual({ cards: [card], tokens: [spirit] });
  });

  it('escapes markup characters in text and attributes', () => {
    const xml = writeCockatriceXml({ cards: [token] });
    expect(xml).toContain('<name>Spirit &amp; Friend</name>');
    expect(xml).not.toContain('Spirit & Friend');
  });

  it('preserves XML character references that would normalize as literal whitespace', () => {
    const { tokens } = cockatriceXmlParser.parseSource(`
      <cockatrice_carddatabase version="4"><cards><card>
        <name>Spirit</name><text>Flying&#10;A &amp; B</text>
        <prop><custom label="A&#10;B&#9;C&#13;D &amp;#10;">X&#13;Y</custom><pt>1/1</pt></prop>
        <set>TK</set><token>1</token>
      </card></cards></cockatrice_carddatabase>
    `);
    expect(tokens[0].prop?.value.custom).toEqual({ label: 'A\nB\tC\rD &#10;', value: 'X\rY' });

    const xml = writeCockatriceXml({ cards: tokens });
    expect(xml).toContain('<text>Flying\nA &amp; B</text>');
    expect(cockatriceXmlParser.parseSource(xml).tokens).toEqual(tokens);
  });

  it('repeats siblings stored as arrays', () => {
    const xml = writeCockatriceXml({ cards: [{ ...token, set: [{ value: 'TK' }, { value: 'M21' }] }] });
    expect(xml.match(/<set>/g)).toHaveLength(2);
  });
});
