import { createContext, useCallback, useContext } from 'react';

export type CardKey = string;

export function makeCardKey(playerId: number, zone: string, cardId: number): CardKey {
  return `${playerId}-${zone}-${cardId}`;
}

// Server ids in a read-only reveal must never select positions in a dump.
export function makeRevealKey(cardId: number): CardKey {
  return `reveal:${cardId}`;
}

export function makePlayerKey(playerId: number): CardKey {
  return `player:${playerId}`;
}

// Inverse of makeCardKey. The zone segment can itself contain hyphens, so split
// on the first and last '-' only; the middle is the zone. Returns null for keys
// that aren't card keys (e.g. makePlayerKey output).
export function parseCardKey(
  key: CardKey,
): { playerId: number; zone: string; cardId: number } | null {
  const first = key.indexOf('-');
  const last = key.lastIndexOf('-');
  if (first < 0 || last <= first) {
    return null;
  }
  const playerId = Number(key.slice(0, first));
  const zone = key.slice(first + 1, last);
  const cardId = Number(key.slice(last + 1));
  if (!Number.isFinite(playerId) || !Number.isFinite(cardId) || zone === '') {
    return null;
  }
  return { playerId, zone, cardId };
}

export interface CardRegistry {
  register(key: CardKey, el: HTMLElement): void;
  unregister(key: CardKey): void;
  get(key: CardKey): HTMLElement | undefined;
  subscribe(listener: () => void): () => void;
}

export const CardRegistryContext = createContext<CardRegistry | null>(null);

export function useCardRegistry(): CardRegistry | null {
  return useContext(CardRegistryContext);
}

export function useRegisterCardRef(key: CardKey | null) {
  const registry = useCardRegistry();
  return useCallback(
    (el: HTMLElement | null) => {
      if (!registry || key == null) {
        return;
      }
      if (el) {
        registry.register(key, el);
      } else {
        registry.unregister(key);
      }
    },
    [registry, key],
  );
}

export function createCardRegistry(): CardRegistry {
  const map = new Map<CardKey, HTMLElement>();
  const listeners = new Set<() => void>();
  const notify = () => {
    listeners.forEach((l) => l());
  };
  return {
    register(key, el) {
      map.set(key, el);
      notify();
    },
    unregister(key) {
      map.delete(key);
      notify();
    },
    get(key) {
      return map.get(key);
    },
    subscribe(l) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
}
