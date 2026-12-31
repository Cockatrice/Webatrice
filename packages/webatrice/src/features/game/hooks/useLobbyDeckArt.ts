import { useState } from 'react';
import { onSessionEnd } from '@app/services/session';

let chosen = false;
onSessionEnd(() => {
  chosen = false;
});

/** Deck art tells Scryfall which cards lead a player's decks, so it stays off until they ask. */
export function useLobbyDeckArt() {
  const [showArt, setShown] = useState(chosen);
  const setShowArt = (show: boolean) => {
    chosen = show;
    setShown(show);
  };
  return { showArt, setShowArt };
}
