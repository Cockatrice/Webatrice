import type { Card, Set, Token, XmlFields, XmlNode } from '../dexie/types';
import { XML_VALUE_ATTRIBUTE } from '../dexie/types/xml';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\r/g, '&#13;');
}

function escapeAttribute(value: string): string {
  // XML also normalizes literal tabs and line feeds to spaces in attributes.
  return escapeXml(value).replace(/\t/g, '&#9;').replace(/\n/g, '&#10;');
}

function writeNode(tag: string, node: XmlNode<string | XmlFields>, indent: string, parent?: string): string {
  const attrs = Object.entries(node)
    .map(([key, value]) => key !== 'value' && typeof value === 'string'
      ? ` ${key === XML_VALUE_ATTRIBUTE ? 'value' : key}="${escapeAttribute(value)}"` : '')
    .join('');
  const { value } = node;
  const newline = indent ? '\n' : '';
  if (value !== null && typeof value === 'object') {
    // Older records can still contain markup. Indentation inside a text field becomes part of its value on import.
    const inline = !indent || tag === 'text' || parent === 'prop';
    const children = writeChildren(value, inline ? '' : `${indent}  `, tag);
    const content = inline ? children : `\n${children}${indent}`;
    return `${indent}<${tag}${attrs}>${content}</${tag}>${newline}`;
  }
  return `${indent}<${tag}${attrs}>${escapeXml(String(value ?? ''))}</${tag}>${newline}`;
}

function writeChildren(record: XmlFields, indent: string, parent: string): string {
  return Object.entries(record)
    .flatMap(([tag, value]) => {
      if (value === undefined) {
        return [];
      }
      const nodes = Array.isArray(value) ? value : [value];
      return nodes.map(node => writeNode(tag, node, indent, parent));
    })
    .join('');
}

function writeRecords(tag: string, records: Readonly<Set | Card | Token>[]): string {
  return records.map(value => writeNode(tag, { value }, '    ')).join('');
}

export function writeCockatriceXml({ sets = [], cards = [] }: { sets?: Set[]; cards?: Array<Card | Token> }): string {
  const setXml = writeRecords('set', sets);
  const cardXml = writeRecords('card', cards);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>\n',
    '<cockatrice_carddatabase version="4">\n',
    `  <sets>\n${setXml}  </sets>\n`,
    `  <cards>\n${cardXml}  </cards>\n`,
    '</cockatrice_carddatabase>\n',
  ].join('');
}
