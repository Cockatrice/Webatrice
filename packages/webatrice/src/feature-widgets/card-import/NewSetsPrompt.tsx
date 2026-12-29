import { useEffect, useId, useRef, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@app/components';
import type { UnknownSetsAnswer } from '@app/services';

import Notice from './Notice';

export type NewSetsChoice = UnknownSetsAnswer | 'view';

export interface NewSetsPromptProps {
  codes: readonly string[];
  onAnswer: (choice: NewSetsChoice) => void;
  /** Takes focus once the prompt has been answered, or the selected tab does if this is disabled. */
  returnFocusTo: RefObject<HTMLElement | null>;
}

const NewSetsPrompt = ({ codes, onAnswer, returnFocusTo }: NewSetsPromptProps) => {
  const { t } = useTranslation();
  const id = useId();
  const isOpen = codes.length > 0;
  const wasOpen = useRef(false);
  useEffect(() => {
    const active = document.activeElement;
    const focusIsLost = active === document.body || active?.getAttribute('role') === 'dialog';
    if (wasOpen.current && !isOpen && focusIsLost) {
      const target = returnFocusTo.current;
      target?.focus();
      if (target?.matches(':disabled')) {
        target.closest('[role="dialog"]')?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
      }
    }
    wasOpen.current = isOpen;
  }, [isOpen, returnFocusTo]);

  if (!isOpen) {
    return null;
  }
  return (
    <Notice severity="warning" role="alertdialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}>
      <strong id={`${id}-title`}>{t('CardDatabaseOverview.newSets.title')}</strong>
      <div id={`${id}-text`}>{t('CardDatabaseOverview.newSets.text', { count: codes.length, codes: codes.join(', ') })}</div>
      <div className="cardDatabase-actions mt-2">
        <Button autoFocus variant="primary" onClick={() => onAnswer('enable')}>{t('CardDatabaseOverview.newSets.yes')}</Button>
        <Button onClick={() => onAnswer('enable-always')}>{t('CardDatabaseOverview.newSets.yesAlways')}</Button>
        <Button onClick={() => onAnswer('keep-disabled')}>{t('CardDatabaseOverview.newSets.no')}</Button>
        <Button onClick={() => onAnswer('view')}>{t('CardDatabaseOverview.newSets.view')}</Button>
      </div>
    </Notice>
  );
};

export default NewSetsPrompt;
