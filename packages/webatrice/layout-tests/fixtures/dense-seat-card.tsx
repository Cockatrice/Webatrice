import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useBattlefieldLayout } from '../../src/features/game/components/battlefield/Battlefield/useBattlefieldLayout';
import { CARD_SCALE_MIN, SeatCardScaleProvider, useCardScaleStyle } from '../../src/features/game/components/ui/CardScaleContext';
import type { BattlefieldCardViewModel } from '../../src/features/game/components/ui/PlayerBoard/playerBoard.types';
import { attachmentLabelEdge } from '../../src/features/game/components/ui/SeatCard/cardLabel';
import Card from '../../src/features/game/components/ui/SeatCard/SeatCard';

const counters = [12, 22, 33, 44, 55, 66].map((value, id) => ({ id, value }));
const base = { slot: { row: 0, col: 0 }, subSlot: 0, scryfallId: '' };
const child = { ...base, tapped: false, attachTargetPlayerId: 1, attachTargetCardId: 1 };
const initialCards: BattlefieldCardViewModel[] = [
  { ...base, id: '1', name: 'Bear', tapped: true, pt: '12/12', annotation: 'A', counters },
  { ...child, id: '2', name: 'Rancor' },
  { ...child, id: '3', name: 'Pacifism' },
];

// Use the board's fan positions and scale. Paint the farthest child first.
function DenseSeatCard() {
  const [cards, setCards] = useState(initialCards);
  const style = useCardScaleStyle();
  const { battlefieldPositions } = useBattlefieldLayout({ cards, playerId: 1, mirrored: false });
  return (
    <div style={{ ...style, position: 'fixed', top: 90, left: 90, zIndex: 1000 }}>
      {cards.slice().reverse().map((card) => {
        const { x, y } = battlefieldPositions.get(card.id)!;
        return (
          <div
            key={card.id}
            data-testid={`dense-${card.id}`}
            onDoubleClick={() => setCards(cards.map((c) => c === card ? { ...c, tapped: !c.tapped } : c))}
            style={{ position: 'absolute', left: x, top: y, transform: card.tapped ? 'rotate(90deg)' : undefined }}
          >
            <Card {...card} attachmentEdge={attachmentLabelEdge(card, cards, 1)} />
          </div>
        );
      })}
    </div>
  );
}

const root = createRoot(document.body.appendChild(document.createElement('div')));

export function renderDenseSeatCard(scale = CARD_SCALE_MIN) {
  root.render(<SeatCardScaleProvider scale={scale}><DenseSeatCard /></SeatCardScaleProvider>);
}

renderDenseSeatCard();
