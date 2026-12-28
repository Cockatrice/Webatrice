// Stock Servatrice uses TEXT for deck contents. It can acknowledge a truncated
// write, so measure the outgoing XML, including escaping and printing hints.
const MAX_DECK_BYTES = 65_535;

export function exceedsDeckStorageLimit(xml: string): boolean {
  return new TextEncoder().encode(xml).byteLength > MAX_DECK_BYTES;
}
