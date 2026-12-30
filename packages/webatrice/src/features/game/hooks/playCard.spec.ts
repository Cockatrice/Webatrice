import { makeCard } from '@cockatrice/datatrice/testing';
import { ZoneName } from '@cockatrice/sockatrice';
import { describe, expect, it, vi } from 'vitest';

import type { Card } from '@app/services';
import { createMockWebClient } from '../../../__test-utils__/mockWebClient';
import { cockatriceXmlParser } from '../../../services/cardDatabase/CockatriceXmlParser';
import { CardDTO } from '../../../services/dexie/DexieDTOs/CardDTO';
import { autoPlayCard, playCardViaTableRow } from './playCard';

vi.mock('../../../services/dexie/DexieDTOs/CardDTO', () => ({
  CardDTO: { get: vi.fn(() => Promise.resolve(undefined)) },
}));

vi.mock('../../../services/cards/catalog/lookup', async () =>
  (await import('../__test-utils__/unknownCardCatalog')).unknownCardCatalog());

function makeWebClient() {
  const webClient = createMockWebClient();
  return { webClient, moveCard: vi.mocked(webClient.request.game.moveCard) };
}

const baseArgs = {
  gameId: 1,
  sourceZone: ZoneName.HAND,
  card: makeCard({ id: 7, name: 'Bear' }),
  faceDown: false,
  isInverted: false,
};

const xmlCard = (row: string, fields: Partial<Card> = {}): Card => ({
  name: { value: baseArgs.card.name },
  tablerow: { value: row },
  ...fields,
});

describe('playCardViaTableRow — owner routing + judge wrap', () => {
  it('plays an own card onto the local table, sent bare (no judge wrap)', async () => {
    vi.mocked(CardDTO.get).mockResolvedValue(xmlCard('1'));
    const { webClient, moveCard } = makeWebClient();

    await playCardViaTableRow({ ...baseArgs, webClient, sourcePlayerId: 1 });

    expect(moveCard).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        startPlayerId: 1,
        targetPlayerId: 1,
        targetZone: ZoneName.TABLE,
      }),
      undefined,
    );
  });

  it('a judge plays a foreign card onto the owner table, wrapped in Command_Judge(target=owner)', async () => {
    vi.mocked(CardDTO.get).mockResolvedValue(xmlCard('1'));
    const { webClient, moveCard } = makeWebClient();

    // sourcePlayerId is the card owner; judgeTargetId resolves to the same owner.
    await playCardViaTableRow({ ...baseArgs, webClient, sourcePlayerId: 2, judgeTargetId: 2 });

    expect(moveCard).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        startPlayerId: 2,
        targetPlayerId: 2,
        targetZone: ZoneName.TABLE,
      }),
      2,
    );
  });

  it('routes an instant (tablerow=3) to the owner stack with the judge wrap', async () => {
    vi.mocked(CardDTO.get).mockResolvedValue(xmlCard('3'));
    const { webClient, moveCard } = makeWebClient();

    await playCardViaTableRow({ ...baseArgs, webClient, sourcePlayerId: 2, judgeTargetId: 2 });

    expect(moveCard).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        startPlayerId: 2,
        targetPlayerId: 2,
        targetZone: ZoneName.STACK,
      }),
      2,
    );
  });
});

describe('autoPlayCard — "Play all nonlands onto the stack"', () => {
  it.each([
    ['0', true, ZoneName.TABLE],
    ['1', true, ZoneName.STACK],
    ['2', true, ZoneName.STACK],
    ['3', true, ZoneName.STACK],
    ['0', false, ZoneName.TABLE],
    ['1', false, ZoneName.TABLE],
    ['2', false, ZoneName.TABLE],
    ['3', false, ZoneName.STACK],
  ])('tablerow %s from hand with playToStack=%s goes to %s, as desktop PlayerActions::playCard', async (tablerow, playToStack, zone) => {
    vi.mocked(CardDTO.get).mockResolvedValue(xmlCard(tablerow));
    const { webClient, moveCard } = makeWebClient();

    await expect(autoPlayCard({ ...baseArgs, webClient, sourcePlayerId: 1, playToStack })).resolves.toBe(zone);

    expect(moveCard).toHaveBeenCalledWith(1, expect.objectContaining({ targetZone: zone, x: -1 }), undefined);
  });

  it('defaults to playing nonlands onto the stack', async () => {
    vi.mocked(CardDTO.get).mockResolvedValue(xmlCard('1'));
    const { webClient } = makeWebClient();

    await expect(autoPlayCard({ ...baseArgs, webClient, sourcePlayerId: 1 })).resolves.toBe(ZoneName.STACK);
  });
});

describe('playCardViaTableRow — row placement (card-database policy)', () => {
  it.each([
    ['0', false, ZoneName.TABLE, 2],
    ['0', true, ZoneName.TABLE, 0],
    ['1', false, ZoneName.TABLE, 1],
    ['1', true, ZoneName.TABLE, 1],
    ['2', false, ZoneName.TABLE, 0],
    ['2', true, ZoneName.TABLE, 2],
    ['3', true, ZoneName.STACK, 0],
    ['9', false, ZoneName.TABLE, 1],
    ['x', true, ZoneName.TABLE, 1],
    [undefined, false, ZoneName.TABLE, 1],
  ])('tablerow %j (inverted: %s) plays to %s row %i', async (raw, isInverted, zone, y) => {
    vi.mocked(CardDTO.get).mockResolvedValue(raw === undefined ? undefined : xmlCard(raw));
    const { webClient, moveCard } = makeWebClient();

    await playCardViaTableRow({ ...baseArgs, isInverted, webClient, sourcePlayerId: 1 });

    expect(moveCard).toHaveBeenCalledWith(1, expect.objectContaining({ targetZone: zone, x: -1, y }), undefined);
  });
});

describe('playCardViaTableRow / autoPlayCard — the played card\'s fields', () => {
  const cardsToMove = (moveCard: ReturnType<typeof makeWebClient>['moveCard']) => moveCard.mock.calls[0][1].cardsToMove;

  it('uses the imported v4 type and P/T when the table row is malformed', async () => {
    const { cards } = cockatriceXmlParser.parseSource(`
      <cockatrice_carddatabase version="4"><card><name>Bear</name><cipt>1</cipt>
        <tablerow><n>2</n></tablerow><prop><type><b>Creature</b></type><pt><b>2/2</b></pt></prop>
      </card></cockatrice_carddatabase>
    `);
    vi.mocked(CardDTO.get).mockResolvedValueOnce(cards[0]);
    const { webClient, moveCard } = makeWebClient();
    await playCardViaTableRow({ ...baseArgs, webClient, sourcePlayerId: 1 });
    expect(moveCard.mock.calls[0][1]).toMatchObject({ targetZone: ZoneName.TABLE, y: 0 });
    expect(cardsToMove(moveCard)).toEqual({ card: [{ cardId: 7, faceDown: false, tapped: true, pt: '2/2' }] });
  });

  it('lands on the battlefield with the printed P/T, tapped when cipt', async () => {
    vi.mocked(CardDTO.get).mockResolvedValue(xmlCard('0', {
      cipt: { value: '1' },
      prop: { value: { pt: { value: '0/3' } } },
    }));
    const { webClient, moveCard } = makeWebClient();

    await autoPlayCard({ ...baseArgs, webClient, sourcePlayerId: 1 });

    expect(cardsToMove(moveCard)).toEqual({ card: [{ cardId: 7, faceDown: false, pt: '0/3', tapped: true }] });
  });

  it('reads only the pt property, as desktop CardInfo::getPowTough, and sends no P/T face down or onto the stack', async () => {
    vi.mocked(CardDTO.get).mockResolvedValueOnce(xmlCard('1', {
      prop: { value: { power: { value: '2' }, toughness: { value: '2' } } },
    }));
    const split = makeWebClient();
    await playCardViaTableRow({ ...baseArgs, webClient: split.webClient, sourcePlayerId: 1 });
    expect(cardsToMove(split.moveCard)).toEqual({ card: [{ cardId: 7, faceDown: false }] });

    vi.mocked(CardDTO.get).mockResolvedValue(xmlCard('1', {
      prop: { value: { pt: { value: '2/2' } } },
    }));
    const table = makeWebClient();
    await playCardViaTableRow({ ...baseArgs, webClient: table.webClient, sourcePlayerId: 1 });
    expect(cardsToMove(table.moveCard)).toEqual({ card: [{ cardId: 7, faceDown: false, pt: '2/2' }] });

    const faceDown = makeWebClient();
    await playCardViaTableRow({ ...baseArgs, webClient: faceDown.webClient, sourcePlayerId: 1, faceDown: true });
    expect(cardsToMove(faceDown.moveCard)).toEqual({ card: [{ cardId: 7, faceDown: true }] });

    const stack = makeWebClient();
    await autoPlayCard({ ...baseArgs, webClient: stack.webClient, sourcePlayerId: 1 });
    expect(stack.moveCard.mock.calls[0][1]).toMatchObject({ targetZone: ZoneName.STACK });
    expect(cardsToMove(stack.moveCard)).toEqual({ card: [{ cardId: 7, faceDown: false }] });
  });
});
