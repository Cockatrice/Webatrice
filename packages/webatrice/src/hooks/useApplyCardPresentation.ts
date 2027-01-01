import { useLayoutEffect } from 'react';
import { CARD_COUNTER_COLOR_KEYS, PREFERENCE_DEFAULTS } from '@app/types';

import { usePreference } from './useSettings';

const ROUNDED_CARD_CORNER_RADIUS = '7.5%';

const MIN_CARD_FONT_SIZE_PX = 9;

// Compare WCAG contrast against black and white in linear sRGB. Do this
// once when preferences change, independent of the theme and card count.
function counterTextColor(hex: string): string {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05) ? '#000000' : '#FFFFFF';
}

export function useApplyCardPresentation(): void {
  const roundCardCorners = usePreference('roundCardCorners');
  const scaleCards = usePreference('scaleCards');
  const maxFontSize = usePreference('maxFontSizeForCards');
  const cardCounterColorA = usePreference('cardCounterColorA');
  const cardCounterColorB = usePreference('cardCounterColorB');
  const cardCounterColorC = usePreference('cardCounterColorC');
  const cardCounterColorD = usePreference('cardCounterColorD');
  const cardCounterColorE = usePreference('cardCounterColorE');
  const cardCounterColorF = usePreference('cardCounterColorF');

  useLayoutEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--card-corner-radius', roundCardCorners ? ROUNDED_CARD_CORNER_RADIUS : '0px');
    root.setProperty('--card-hover-scale', scaleCards ? '1.1' : '1');
    root.setProperty('--card-info-font-size', `${Math.max(MIN_CARD_FONT_SIZE_PX, maxFontSize)}px`);
  }, [roundCardCorners, scaleCards, maxFontSize]);

  useLayoutEffect(() => {
    const root = document.documentElement.style;
    [cardCounterColorA, cardCounterColorB, cardCounterColorC, cardCounterColorD, cardCounterColorE, cardCounterColorF]
      .forEach((color, id) => {
        const hex = typeof color === 'string' && /^[0-9a-f]{6}$/i.test(color)
          ? color : PREFERENCE_DEFAULTS[CARD_COUNTER_COLOR_KEYS[id]];
        root.setProperty(`--card-counter-${id}`, `#${hex}`);
        root.setProperty(`--card-counter-text-${id}`, counterTextColor(hex));
      });
  }, [cardCounterColorA, cardCounterColorB, cardCounterColorC, cardCounterColorD, cardCounterColorE, cardCounterColorF]);
}
