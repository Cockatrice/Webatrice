import type { ReactNode } from 'react';
import { usePreference } from '@app/hooks';
import type { ZoneBackgroundZone } from '@app/types';

import PlaymatArt from '../../PlayerPlaymat/PlaymatArt';

export default function ZoneBackground({ zone, children }: { zone: ZoneBackgroundZone; children?: ReactNode }) {
  const background = usePreference('zoneBackgrounds')?.[zone];
  if (!background?.cardName) {
    return children ?? null;
  }
  return <PlaymatArt art={background} testId={`zone-background-${zone}`} style={{ zIndex: -1 }} />;
}
