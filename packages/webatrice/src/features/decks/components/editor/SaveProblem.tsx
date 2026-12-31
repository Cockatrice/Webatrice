import { useTranslation } from 'react-i18next';
import { CircleAlert } from 'lucide-react';

import type { SaveState } from '../../hooks/useDeckAutosave';

export const isSaveProblem = (state: SaveState): boolean => state === 'failed' || state === 'tooLarge';

/** Leave `onRetry` out where autosave is held, because a retry would then clear the warning without sending anything. */
export function SaveProblem({ state, onRetry }: { state: SaveState; onRetry?: () => void }) {
  const { t } = useTranslation();
  if (state === 'tooLarge') {
    return <span role="alert" className="whitespace-normal text-danger">{t('DeckStorageSize.save')}</span>;
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-danger" role="alert" title={onRetry && t('DeckHeader.saveFailedHint')}>
      <CircleAlert size={12} /> {t('DeckHeader.saveFailed')}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="underline hover:text-danger/80 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-accent"
        >
          {t('DeckHeader.retrySave')}
        </button>
      )}
    </span>
  );
}
