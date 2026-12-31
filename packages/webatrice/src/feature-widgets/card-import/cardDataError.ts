export interface CardDataError {
  key: 'load' | 'save' | 'storageFull';
}

// Dexie wraps the browser's error, for example when a transaction aborts.
export function isStorageFull(error: unknown): boolean {
  const { name, inner } = (error ?? {}) as { name?: string; inner?: unknown };
  return name === 'QuotaExceededError' || (inner !== undefined && inner !== error && isStorageFull(inner));
}

/** The error's own text is technical English, so it goes to the console and the player gets our words. */
export function toCardDataError(key: 'load' | 'save', error: unknown): CardDataError {
  console.error(`Card data ${key} failed`, error);
  return { key: isStorageFull(error) ? 'storageFull' : key };
}
