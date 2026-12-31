import { deckArtUrl, savedDeckArtUrl } from './deckArt';

describe('deckArtUrl', () => {
  it('prefers the banner card, then the commander printing, then the commander name', () => {
    expect(deckArtUrl({ bannerCard: ' Sol Ring ', commanderScryfallId: 'id' }))
      .toBe('https://api.scryfall.com/cards/named?exact=Sol%20Ring&format=image&version=art_crop');
    expect(deckArtUrl({ commanderScryfallId: 'id-a', commanderName: 'Atraxa' }))
      .toBe('https://api.scryfall.com/cards/id-a?format=image&version=art_crop');
    expect(deckArtUrl({ commanderName: 'Atraxa, Grand Unifier' }))
      .toBe('https://api.scryfall.com/cards/named?exact=Atraxa%2C%20Grand%20Unifier&format=image&version=art_crop');
    expect(deckArtUrl({ bannerCard: 'Sol Ring', bannerCardProviderId: '0afa0e33-4804-4b00-b625-c2d6b61090fc' }))
      .toBe('https://api.scryfall.com/cards/0afa0e33-4804-4b00-b625-c2d6b61090fc?format=image&version=art_crop');
    expect(deckArtUrl({ bannerCard: 'Sol Ring', bannerCardProviderId: 'not-a-uuid' }))
      .toBe('https://api.scryfall.com/cards/named?exact=Sol%20Ring&format=image&version=art_crop');
    expect(deckArtUrl({ bannerCard: '  ' })).toBeNull();
    expect(deckArtUrl(undefined)).toBeNull();
  });
});

describe('savedDeckArtUrl', () => {
  it('uses the listed banner first, without the saved printing of another card', () => {
    const summary = { bannerCard: 'Sol Ring', bannerCardProviderId: '0afa0e33-4804-4b00-b625-c2d6b61090fc' };
    expect(savedDeckArtUrl({ bannerCardName: 'Opt' }, summary)).toBe(deckArtUrl({ bannerCard: 'Opt' }));
    expect(savedDeckArtUrl({ bannerCardName: 'Opt' }, undefined)).toBe(deckArtUrl({ bannerCard: 'Opt' }));
    expect(savedDeckArtUrl({}, summary)).toBe(deckArtUrl(summary));
    expect(savedDeckArtUrl({}, undefined)).toBeNull();
  });
});
