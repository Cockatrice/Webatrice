import type { TFunction } from 'i18next';
import type { LogSegment } from '@cockatrice/datatrice';

export interface FormattedLog { text: string; segments: LogSegment[] }
export const plain = (text: string): LogSegment => ({ text, kind: 'plain' });
export const p = (text: string): LogSegment => ({ text, kind: 'player' });
export const n = (text: string): LogSegment => ({ text, kind: 'number' });

// A number goes to the translation as it is, so a language can pick its own singular and plural.
export type LogValue = string | number | LogSegment;

// Our placeholders, or a number the translation wrote: "3", "-1", "1,000".
const VALUES = /\uE000(\d+)\uE001|(?:(?<!\w)-)?\d+(?:[.,\u00a0\u202f]\d{3})*/g;

export function translatedLog(t: TFunction, key: string, values: Record<string, LogValue> = {}): FormattedLog {
  const tokens: LogSegment[] = [];
  const translated = t(key, Object.fromEntries(Object.entries(values).map(([name, value]) => [
    name,
    typeof value === 'number' ? value : `\uE000${tokens.push(typeof value === 'string' ? plain(value) : value) - 1}\uE001`,
  ])));
  const segments: LogSegment[] = [];
  const append = (segment: LogSegment) => {
    if (!segment.text) {
      return;
    }
    const last = segments[segments.length - 1];
    if (last?.kind === 'plain' && segment.kind === 'plain') {
      last.text += segment.text;
    } else {
      segments.push({ ...segment });
    }
  };
  let offset = 0;
  for (const match of translated.matchAll(VALUES)) {
    append(plain(translated.slice(offset, match.index)));
    append(tokens[Number(match[1])] ?? n(match[0]));
    offset = match.index! + match[0].length;
  }
  append(plain(translated.slice(offset)));
  return { text: segments.map(segment => segment.text).join(''), segments };
}
