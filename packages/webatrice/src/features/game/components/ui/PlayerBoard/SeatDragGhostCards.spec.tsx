import { render } from '@testing-library/react';

import { CARD_BACK_URL } from '../SeatCard/cardSize';
import type { PlayerSeat } from './usePlayerSeat';
import { PlayerSeatProvider } from './PlayerSeatContext';
import SeatDragGhostCards, { type SeatDragGhostCardsProps } from './SeatDragGhostCards';

vi.mock('../SeatCard/SeatCard', () => ({
  default: ({ name, pt, tapped, attachmentEdge }: {
    name: string; pt?: string; tapped?: boolean; attachmentEdge?: string;
  }) => (
    <span data-testid="face" data-tapped={tapped} data-edge={attachmentEdge}>{`${name} ${pt ?? ''}`.trim()}</span>
  ),
}));

const near = { id: '2', name: 'Rancor', scryfallId: '', tapped: false, attachTargetCardId: 0, attachTargetPlayerId: 1 };
const far = { ...near, id: '3', name: 'Pacifism' };
const greaves = { ...near, id: '4', name: 'Lightning Greaves', tapped: true };
const last = { ...near, id: '5', name: 'Curiosity' };
const seat = {
  playerId: 1,
  battlefieldDisplayList: [{ id: '0', tapped: true }, near, far, greaves, last],
  cardMetaByName: new Map([['Bear', { typeLine: 'Creature', pt: '2/2' }]]),
  resolveFaceImageUri: () => undefined,
} as unknown as PlayerSeat;

function renderGhost(props: Partial<SeatDragGhostCardsProps>) {
  return render(
    <PlayerSeatProvider value={seat}>
      <SeatDragGhostCards
        cards={[{ id: '1', name: 'Bear', scryfallId: '' }, { id: '2', name: 'Opt', scryfallId: '' }]}
        zone="hand"
        lent={false}
        origin={{ x: 100, y: 50 }}
        {...props}
      />
    </PlayerSeatProvider>,
  );
}

describe('SeatDragGhostCards', () => {
  it('shows the dragged faces under the pointer, fanned a little, with the printed P/T as fallback', () => {
    const { container, getAllByTestId } = renderGhost({});
    expect(getAllByTestId('face').map((el) => el.textContent)).toEqual(['Bear 2/2', 'Opt']);
    const ghosts = container.querySelectorAll<HTMLElement>('[data-drag-ghost]');
    expect([ghosts[0].style.left, ghosts[0].style.top, ghosts[1].style.left]).toEqual(['100px', '50px', '104px']);
  });

  it('shows a card back for an own library card, whose position the server decides', () => {
    const { container, queryAllByTestId } = renderGhost({ zone: 'library' });
    expect(queryAllByTestId('face')).toHaveLength(0);
    expect(container.querySelectorAll(`img[src="${CARD_BACK_URL}"]`)).toHaveLength(2);
  });

  it('shows the face of a lent library card', () => {
    const { getAllByTestId } = renderGhost({ zone: 'library', lent: true });
    expect(getAllByTestId('face')).toHaveLength(2);
  });

  it('turns a tapped battlefield card the way it rests', () => {
    const card = { id: '0', name: 'Bear', scryfallId: '', tapped: true };
    const { container, getByTestId } = renderGhost({
      zone: 'battlefield',
      cards: [card],
    });
    expect(container.querySelector<HTMLElement>('[data-drag-ghost]')!.style.transform).toBe('rotate(92deg)');
    expect(getByTestId('face')).toHaveAttribute('data-tapped', 'true');
    expect(getByTestId('face')).not.toHaveAttribute('data-edge');
  });

  it('uses the full fan order for attachments even if the drag selection is reversed', () => {
    const { getAllByTestId } = renderGhost({ zone: 'battlefield', cards: [{ ...far }, { ...near }] });
    const [outer, inner] = getAllByTestId('face');
    expect(outer).toHaveAttribute('data-edge', 'left');
    expect(inner).toHaveAttribute('data-edge', 'top');
  });

  it('accounts for an unselected sibling covering part of the strip above a tapped card', () => {
    const { getAllByTestId } = renderGhost({ zone: 'battlefield', cards: [{ ...last }, { ...greaves }] });
    const [outer, inner] = getAllByTestId('face');
    expect(outer).toHaveTextContent('Curiosity');
    expect(outer).toHaveAttribute('data-edge', 'corner');
    expect(inner).toHaveTextContent('Lightning Greaves');
    expect(inner).toHaveAttribute('data-tapped', 'true');
    expect(inner).toHaveAttribute('data-edge', 'left');
  });
});
