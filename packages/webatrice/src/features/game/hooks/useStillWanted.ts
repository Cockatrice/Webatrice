import { useCallback, useEffect, useRef } from 'react';

// Card details can arrive minutes late: Scryfall requests have no time limit, and a rate limit pauses them for 30 seconds or more.
const LONGEST_WAIT_MS = 5_000;

/**
 * For a command that waits for card details. Call the result when the player acts, and what it returns before sending:
 * false once the board has gone, which includes another game or a new round (both reuse card ids), or too long has passed.
 */
export function useStillWanted(): () => () => boolean {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return useCallback(() => {
    const askedAt = performance.now();
    return () => mounted.current && performance.now() - askedAt < LONGEST_WAIT_MS;
  }, []);
}
