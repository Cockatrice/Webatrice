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

// battlefieldSlots fans children in display-list order. Only the first
// sits directly below a tapped parent. Each further card is covered by
// the previous child at the same height, leaving its left edge exposed.
export function attachmentLabelEdge(
  card: BattlefieldCardViewModel,
  cards: readonly BattlefieldCardViewModel[],
  playerId: number,
): 'top' | 'left' | undefined {
  const id = card.attachTargetCardId;
  if (id == null || id < 0 || card.attachTargetPlayerId !== playerId) {
    return undefined;
  }
  const parent = cards.find((c) => seatCardKey(c) === String(id));
  if (!parent) {
    return undefined;
  }
  const first = cards.find((c) => c.attachTargetPlayerId === playerId && c.attachTargetCardId === id);
  return parent.tapped && first && seatCardKey(first) === seatCardKey(card) ? 'top' : 'left';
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
