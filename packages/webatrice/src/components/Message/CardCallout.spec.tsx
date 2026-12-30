import { act, fireEvent, render, screen } from '@testing-library/react';

import { CardDTO, TokenDTO, cockatriceXmlParser, type Card, type Token } from '@app/services';
import CardCallout from './CardCallout';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@app/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/hooks')>()),
  useCardImageUrls: () => [],
}));

let onIntersect: IntersectionObserverCallback;
beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) {
      onIntersect = callback;
    }
    observe = vi.fn();
    disconnect = vi.fn();
  });
});
afterEach(() => vi.unstubAllGlobals());

const SAPROLING = {
  name: { value: 'Saproling' },
  text: { value: ' Rules ' },
  prop: { value: { type: { value: 'Token Creature — Saproling' }, pt: { value: '1/1' } } },
};

async function renderCallout({ token, card }: { token?: Token; card?: Card } = { token: SAPROLING }) {
  vi.spyOn(CardDTO, 'get').mockResolvedValue(card);
  vi.spyOn(TokenDTO, 'get').mockResolvedValue(token);
  render(<CardCallout name="Saproling" />);
  await act(async () => {});
  return screen.getByRole('button', { name: 'Saproling' });
}

describe('CardCallout', () => {
  it('previews the card while the name has keyboard focus', async () => {
    const name = await renderCallout();

    act(() => name.focus());
    expect(screen.getByAltText('Saproling')).toBeInTheDocument();

    expect(screen.getByText('Rules').textContent).toBe(' Rules ');
    act(() => name.blur());
    expect(screen.queryByAltText('Saproling')).not.toBeInTheDocument();
  });

  it('describes the focused name with the card\'s type line and P/T', async () => {
    const name = await renderCallout();

    act(() => name.focus());

    expect(name).toHaveAccessibleDescription('Token Creature — Saproling, 1/1');
  });

  it('adds no description when the card has no type line or P/T', async () => {
    const name = await renderCallout({ token: { name: { value: 'Saproling' } } });

    act(() => name.focus());

    expect(name).not.toHaveAttribute('aria-describedby');
  });

  it.each(['card', 'token'])('previews the last v4 %s properties and all their text', async (kind) => {
    const { cards, tokens } = cockatriceXmlParser.parseSource(`
      <cockatrice_carddatabase version="4"><card>
        <name>Saproling</name><token>${kind === 'token' ? 1 : 0}</token>
        <text>Old rules</text><text>New <b>rules</b> here</text>
        <prop><type>Old</type><type>Token <b>Creature</b></type><pt>2/2</pt><pt><b>1</b>/1</pt></prop>
      </card></cockatrice_carddatabase>
    `);
    const name = await renderCallout({ token: tokens[0], card: cards[0] });
    act(() => name.focus());

    expect(name).toHaveAccessibleDescription('Token Creature, 1/1');
    expect(screen.getByText('CardDetails.label.pt')).toBeInTheDocument();
    expect(screen.getByText('1/1')).toBeInTheDocument();
    expect(screen.getByText('New rules here')).toBeInTheDocument();
  });

  it('shows rules text on a token without a property block', async () => {
    const { tokens } = cockatriceXmlParser.parseSource(`
      <cockatrice_carddatabase version="4"><card>
        <name>Saproling</name><text><b>Rules</b></text><token>1</token>
      </card></cockatrice_carddatabase>
    `);
    const name = await renderCallout({ token: tokens[0] });
    act(() => name.focus());
    expect(screen.getByText('Rules')).toBeInTheDocument();
  });

  it('still safely previews an old record containing nested XML without interpreting its missing text', async () => {
    const { tokens } = cockatriceXmlParser.parseSource(`
      <cockatrice_tokens><card><name>Saproling</name><text><b>Rules</b></text>
        <prop><type><b>Creature</b></type><maintype>Token</maintype><pt><b>1/1</b></pt></prop>
      </card></cockatrice_tokens>
    `);
    const name = await renderCallout({ token: tokens[0] });
    act(() => name.focus());
    expect(name).toHaveAccessibleDescription('Token');
    expect(screen.queryByText('CardDetails.label.type')).not.toBeInTheDocument();
    expect(screen.queryByText('CardDetails.label.pt')).not.toBeInTheDocument();
    expect(screen.queryByText('Rules')).not.toBeInTheDocument();
    expect(tokens[0].text).toEqual({ value: { b: { value: 'Rules' } } });
  });

  it('shows the formatted mana cost and trims only the card rules text', async () => {
    const { cards } = cockatriceXmlParser.parseSource(`
      <cockatrice_carddatabase version="4"><card><name>Saproling</name><text> Rules </text>
        <prop><manacost>{2}{G}</manacost><colors> G </colors></prop>
      </card></cockatrice_carddatabase>
    `);
    const name = await renderCallout({ card: cards[0] });
    act(() => name.focus());
    expect(screen.getByText('2G')).toBeInTheDocument();
    expect(screen.getByText('G').textContent).toBe(' G ');
    expect(screen.getByText('Rules').textContent).toBe('Rules');
  });

  it('hides the preview on Escape without moving focus', async () => {
    const name = await renderCallout();
    act(() => name.focus());

    fireEvent.keyDown(name, { key: 'Escape' });

    expect(screen.queryByAltText('Saproling')).not.toBeInTheDocument();
    expect(name).toHaveFocus();
  });

  const seen = (isIntersecting: boolean) =>
    act(() => onIntersect([{ isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver));

  it('never opens the preview if the name scrolled out of sight during the lookup', async () => {
    let finishLookup = (_card: CardDTO) => {};
    vi.spyOn(CardDTO, 'get').mockReturnValue(new Promise<CardDTO>((resolve) => {
      finishLookup = resolve;
    }) as unknown as ReturnType<typeof CardDTO.get>);
    render(<CardCallout name="Saproling" />);
    act(() => screen.getByRole('button', { name: 'Saproling' }).focus());

    seen(true);
    seen(false);
    await act(async () => finishLookup(SAPROLING as unknown as CardDTO));

    expect(screen.queryByAltText('Saproling')).not.toBeInTheDocument();
  });

  it('hides the preview once the name scrolls out of sight', async () => {
    const name = await renderCallout();
    act(() => name.focus());

    seen(false); // Not scrolled into view yet.
    seen(true);
    expect(screen.getByAltText('Saproling')).toBeInTheDocument();
    seen(false);
    expect(screen.queryByAltText('Saproling')).not.toBeInTheDocument();
    expect(name).toHaveFocus();
  });

  it('still previews on hover', async () => {
    const name = await renderCallout();

    fireEvent.mouseEnter(name);
    expect(screen.getByAltText('Saproling')).toBeInTheDocument();

    fireEvent.mouseLeave(name);
    expect(screen.queryByAltText('Saproling')).not.toBeInTheDocument();
  });
});
