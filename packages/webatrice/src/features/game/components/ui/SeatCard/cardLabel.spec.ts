import i18n from 'i18next';
import ICU from 'i18next-icu';

import type { BattlefieldCardViewModel } from '../PlayerBoard/playerBoard.types';
import seatCardText from './SeatCard.i18n.json';
import { attachmentLabelEdge, cardLabel, counterLetter } from './cardLabel';

const i18nInstance = i18n.createInstance();
void i18nInstance.use(ICU).init({
  lng: 'en-US',
  resources: { 'en-US': { translation: seatCardText } },
  interpolation: { escapeValue: false },
});
const t = i18nInstance.t;

describe('attachmentLabelEdge', () => {
  const parent: BattlefieldCardViewModel = {
    id: '0', name: 'Bear', scryfallId: '', slot: { row: 0, col: 0 }, subSlot: 0, tapped: false,
  };
  const near = { ...parent, id: '1', name: 'Rancor', attachTargetCardId: 0, attachTargetPlayerId: 1 };
  const far = { ...near, id: '2', name: 'Pacifism' };

  it.each([
    // Parent, near and far tapped, followed by the two exposed edges.
    [false, false, false, 'left', 'left'],
    [false, false, true, 'left', 'left'],
    [false, true, false, 'left', 'corner'],
    [false, true, true, 'left', 'left'],
    [true, false, false, 'top', 'left'],
    [true, false, true, 'top', 'left'],
    [true, true, false, 'left', 'above-sibling'],
    [true, true, true, 'left', 'left'],
  ] as const)('tapped parent=%s, near=%s, far=%s', (parentTapped, nearTapped, farTapped, nearEdge, farEdge) => {
    const inner = { ...near, tapped: nearTapped };
    const outer = { ...far, tapped: farTapped };
    const cards = [{ ...parent, tapped: parentTapped }, inner, outer];
    expect(attachmentLabelEdge(inner, cards, 1)).toBe(nearEdge);
    expect(attachmentLabelEdge(outer, cards, 1)).toBe(farEdge);
  });

  it('checks the sibling two places in when the parent is farther away', () => {
    const middle = { ...near, id: '3', tapped: true };
    expect(attachmentLabelEdge(far, [{ ...parent, tapped: true }, near, middle, far], 1)).toBe('corner');
    expect(attachmentLabelEdge(far, [parent, { ...near, tapped: true }, middle, far], 1)).toBe('above-sibling');
  });

  it('locates a copied foreign attachment even when a local sibling has the same id', () => {
    const foreign = { ...far, id: near.id, ownerPlayerId: 2, foreignKey: '2-table-1' };
    const cards = [parent, { ...near, tapped: true }, foreign];
    expect(attachmentLabelEdge({ ...foreign }, cards, 1)).toBe('corner');
  });

  it('leaves cards outside a visible local fan alone', () => {
    expect(attachmentLabelEdge(parent, [parent, near], 1)).toBeUndefined();
    expect(attachmentLabelEdge({ ...near, attachTargetCardId: -1 }, [parent, near], 1)).toBeUndefined();
    expect(attachmentLabelEdge(near, [near], 1)).toBeUndefined();
    expect(attachmentLabelEdge(near, [parent, far], 1)).toBeUndefined();
    expect(attachmentLabelEdge(near, [parent, near], 2)).toBeUndefined();
  });
});

describe('cardLabel', () => {
  it('is the card name alone for a plain card', () => {
    expect(cardLabel(t, { name: 'Llanowar Elves' })).toBe('Llanowar Elves');
  });

  it('reads out the state the board shows only in pictures', () => {
    expect(cardLabel(t, {
      name: 'Grizzly Bears',
      tapped: true,
      doesntUntap: true,
      attached: true,
      pt: '3/3',
      counters: [{ id: 0, value: 2 }, { id: 2, value: 1 }],
      annotation: 'blocking',
    })).toBe(
      'Grizzly Bears, tapped, doesn\'t untap, attached, power and toughness 3/3, 2 counters A, 1 counter C, note: blocking',
    );
  });

  it('names a face-down card by its id, as the board does', () => {
    expect(cardLabel(t, { name: '', id: '12', faceDown: true, pt: '2/2' })).toBe('Face-down card #12, power and toughness 2/2');
  });

  it('does not read the hidden name when a face-down card has no id', () => {
    expect(cardLabel(t, { name: 'Secret', faceDown: true, tapped: true })).toBe('Face-down card #?, tapped');
  });

  it('letters counters as the card menu does', () => {
    expect([0, 1, 5].map(counterLetter)).toEqual(['A', 'B', 'F']);
  });
});
