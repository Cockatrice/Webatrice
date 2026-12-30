import { render } from '@testing-library/react';
import { Trans } from 'react-i18next';

import { formatLogDescriptor } from './feature-widgets/replay-player/formatLogDescriptor';
import i18n from './i18n';

const FILES: Record<string, object> = {
  ru: {
    ZoneStack: { pile: '{zone}: {count, plural, one {# карта} few {# карты} many {# карт} other {# карты}}' },
    DeckGridToolbar: { summary: '{decks, plural, one {# колода}}' },
  },
  yue: {},
  fr: { ZoneStack: { pile: '{zone}, {count, plural, one {# carte} other {# cartes}}' } },
};

describe('plurals in the app\'s languages', () => {
  beforeAll(() => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      new Response(JSON.stringify(FILES[/locales\/(\w+)\//.exec(url)![1]]))));
  });
  afterAll(async () => {
    await i18n.changeLanguage('en_US');
    vi.unstubAllGlobals();
  });

  const pile = (count: number) => i18n.t('ZoneStack.pile', { zone: 'Z', count });
  const draw = (count: number) =>
    formatLogDescriptor({ kind: 'cardsDrawn', params: { actor: { id: 1, name: 'Alice' }, count } }, i18n.t).text;

  it.each(['yue', 'ru', 'fr'])('gives English texts English plurals while the app is in %s', async (language) => {
    await i18n.changeLanguage(language);
    expect([0, 1, 21].map(draw)).toEqual(['Alice draws 0 cards.', 'Alice draws 1 card.', 'Alice draws 21 cards.']);
  });

  it('gives an ordinary English text English plurals', async () => {
    await i18n.changeLanguage('yue');
    expect([1, 2].map(pile)).toEqual(['Z, 1 card', 'Z, 2 cards']);
  });

  it('keeps each language\'s own plurals for its own texts', async () => {
    await i18n.changeLanguage('ru');
    expect([1, 3, 5, 21].map(pile)).toEqual(['Z: 1 карта', 'Z: 3 карты', 'Z: 5 карт', 'Z: 21 карта']);
    await i18n.changeLanguage('fr');
    expect([0, 1, 2].map(pile)).toEqual(['Z, 0 carte', 'Z, 1 carte', 'Z, 2 cartes']);
  });

  it('does the same inside a text with markup', async () => {
    await i18n.changeLanguage('ru');
    const { container } = render(
      <Trans i18n={i18n} i18nKey="QuickFilterBar.count" values={{ visible: 3, total: 21 }} components={{ b: <b /> }} />,
    );
    expect(container.innerHTML).toBe('<b>3</b> of 21 games');
  });

  it('still shows the English in place of a translation that cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await i18n.changeLanguage('ru');
    expect(i18n.t('DeckGridToolbar.summary', { decks: 21, folders: 1 })).toBe('21 decks in 1 folder');
  });
});
