import { act } from '@testing-library/react';
import { onTestFinished } from 'vitest';
import type { GameImageLookup } from '../services/cardImages';

async function cardMetadata(name: string): Promise<GameImageLookup> {
  return {
    card: {
      found: true, source: 'scryfall', name, typeLine: name.endsWith('Token') ? 'Token Creature' : 'Creature',
      printings: [{ scryfallId: 'resolved-id' }],
    },
  };
}

export const lookupGameCard = vi.fn(cardMetadata);

// The chosen printing must win both before and after the catalogue replies.
export function deferCardImageLookup() {
  const { promise, resolve } = Promise.withResolvers<void>();
  const request = vi.fn(async (name: string) => {
    await promise;
    return cardMetadata(name);
  });
  lookupGameCard.mockImplementationOnce(request);
  onTestFinished(() => {
    lookupGameCard.mockReset();
    resolve();
  });
  return { request, finish: () => act(async () => resolve()) };
}
