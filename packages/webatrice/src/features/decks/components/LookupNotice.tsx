import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleAlert, RefreshCw } from 'lucide-react';

import { Button } from '@app/components';
import { cx } from '@app/utils';

export const LOOKUP_FAILURE_KEYS = {
  failed: 'DeckImport.lookup.failed',
  rateLimited: 'DeckImport.lookup.rateLimited',
} as const;

/** Says that Scryfall gave no answer, next to whatever did load, and offers another try. */
export function LookupNotice({ message, onRetry, focusOnRetry, className }: {
  message: string;
  onRetry: () => void;
  /** Takes focus when Retry is used, because the notice and its button then go away. */
  focusOnRetry: RefObject<HTMLElement | null>;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className={cx(
        'flex items-start gap-2 rounded-ui border border-warning/30 bg-warning/10 px-2.5 py-2 text-[12px] text-warning',
        className,
      )}
    >
      <CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{message}</span>
      <Button
        size="sm"
        icon={<RefreshCw size={11} aria-hidden />}
        onClick={() => {
          focusOnRetry.current?.focus();
          onRetry();
        }}
      >
        {t('Decks.retry')}
      </Button>
    </div>
  );
}
