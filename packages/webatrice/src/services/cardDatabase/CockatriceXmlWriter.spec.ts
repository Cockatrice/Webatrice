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

  it('preserves repeated and nested properties without reading them as text', () => {
    const card: Card = {
      name: { value: 'Summoner' },
      prop: { value: {
        type: [{ value: 'Creature' }, { value: 'Wizard' }],
        pt: { value: { power: { value: '1' } } },
        colors: { value: ' U ' },
      } },
      set: { value: 'TK' },
    };

    const [read] = cockatriceXmlParser.parseSource(writeCockatriceXml({ cards: [card] })).cards;
    expect(read).toEqual(card);
    expect(xmlText(read.prop?.value.type)).toBeUndefined();
    expect(xmlText(read.prop?.value.pt)).toBeUndefined();
    expect(xmlText(read.prop?.value.colors)).toBe(' U ');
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
