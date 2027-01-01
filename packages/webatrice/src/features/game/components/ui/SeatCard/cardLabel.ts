import type { TFunction } from 'i18next';

import { seatCardKey } from '../../../utils/selection';
import type { BattlefieldCardViewModel } from '../PlayerBoard/playerBoard.types';
import { COUNTER_TYPE_LABELS } from './counterColors';

export interface CardLabelState {
  name: string;
  id?: string;
  faceDown?: boolean;
  tapped?: boolean;
  doesntUntap?: boolean;
  attached?: boolean;
  pt?: string;
  counters?: readonly { id: number; value: number }[];
  annotation?: string;
}

export function counterLetter(id: number): string {
  return COUNTER_TYPE_LABELS[id] ?? String(id);
}

export type AttachmentLabelEdge = 'left' | 'top' | 'above-sibling' | 'corner';

// battlefieldSlots fans children in display-list order, nearest first.
// Compare seat keys because a drag ghost can have a copy of the card.
export function attachmentLabelEdge(
  card: BattlefieldCardViewModel,
  cards: readonly BattlefieldCardViewModel[],
  playerId: number,
): AttachmentLabelEdge | undefined {
  const id = card.attachTargetCardId;
  if (id == null || id < 0 || card.attachTargetPlayerId !== playerId) {
    return undefined;
  }
  const parent = cards.find((c) => seatCardKey(c) === String(id));
  if (!parent) {
    return undefined;
  }
  const siblings = cards.filter((c) => c.attachTargetPlayerId === playerId && c.attachTargetCardId === id);
  const index = siblings.findIndex((c) => seatCardKey(c) === seatCardKey(card));
  if (index < 0) {
    return undefined;
  }
  const covering = siblings[index - 1] ?? parent;
  if (card.tapped || !covering.tapped) {
    return 'left';
  }
  if (index === 0) {
    return 'top';
  }
  // A sideways sibling extends into the spine, leaving a shallow strip
  // above it. An upright card two steps in covers the last third of it.
  return (siblings[index - 2] ?? parent).tapped ? 'above-sibling' : 'corner';
}

export function cardLabel(t: TFunction, card: CardLabelState): string {
  const parts = [card.faceDown ? t('SeatCard.faceDown', { id: `#${card.id ?? '?'}` }) : card.name];
  if (card.tapped) {
    parts.push(t('SeatCard.tapped'));
  }
  if (card.doesntUntap) {
    parts.push(t('SeatCard.doesntUntap'));
  }
  if (card.attached) {
    parts.push(t('SeatCard.attached'));
  }
  if (card.pt) {
    parts.push(t('SeatCard.pt', { pt: card.pt }));
  }
  for (const counter of card.counters ?? []) {
    parts.push(t('SeatCard.counter', { count: counter.value, letter: counterLetter(counter.id) }));
  }
  if (card.annotation) {
    parts.push(t('SeatCard.annotation', { text: card.annotation }));
  }
  return parts.join(', ');
}
