import type { ReactNode } from 'react';

import { useApplyAnimationPolicy, useApplyCardPresentation, useApplyColorScheme } from '@app/hooks';

/** Puts the player's colors, card appearance and animation settings on the page, where our styles read them. */
export default function AppTheme({ children }: { children: ReactNode }) {
  useApplyColorScheme();
  useApplyCardPresentation();
  useApplyAnimationPolicy();
  return children;
}
