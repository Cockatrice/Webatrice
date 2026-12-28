// The three-byte character makes the string length smaller than either byte boundary.
export function sizedDeckXml(bytes: number): string {
  const before = '<cockatrice_deck version="1"><deckname>Burn</deckname><comments>';
  const after = '</comments><zone name="main"><card name="Lightning Bolt" number="4"/></zone></cockatrice_deck>';
  return before + '界' + 'x'.repeat(bytes - before.length - after.length - 3) + after;
}
