import { memo, useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, TextInput } from '@app/components';
import { DialogShell } from '@app/dialogs';

import { useGameDialogsContext } from '../../components/ui/GameDialogsContext';
import { useRollDieDialog } from './useRollDieDialog';

export const DEFAULT_DIE_SIDES = 6;
export const DEFAULT_DIE_COUNT = 1;

// Self-sources its open state, the seeded last-roll values, and the submit /
// cancel handlers from GameDialogsContext, so Game renders it propless.
function RollDieDialog() {
  const { t } = useTranslation();
  const formId = useId();
  const errorId = useId();
  const { rollDieOpen, lastDieSides, lastDieCount, handleRollDieSubmit, closeRollDie } =
    useGameDialogsContext();
  const { sides, count, error, handleSidesChange, handleCountChange, handleSubmit } =
    useRollDieDialog({
      isOpen: rollDieOpen,
      lastSides: lastDieSides,
      lastCount: lastDieCount,
      onSubmit: handleRollDieSubmit,
    });

  const fields = [
    { name: 'sides', label: t('RollDieDialog.sides'), value: sides, change: handleSidesChange },
    { name: 'count', label: t('RollDieDialog.count'), value: count, change: handleCountChange },
  ];

  return (
    <DialogShell
      isOpen={rollDieOpen}
      handleClose={closeRollDie}
      title={t('RollDieDialog.title')}
      maxWidth="max-w-xs"
      footer={(
        <>
          <Button onClick={closeRollDie}>{t('Common.action.cancel')}</Button>
          <Button type="submit" form={formId} variant="primary">{t('RollDieDialog.roll')}</Button>
        </>
      )}
    >
      <form id={formId} className="flex flex-col gap-3" onSubmit={handleSubmit}>
        {fields.map(({ name, label, value, change }) => {
          const invalid = error?.field === name;
          return (
            <div key={name}>
              <TextInput
                label={label}
                icon={null}
                inputMode="numeric"
                value={value}
                onChange={(e) => change(e.target.value)}
                aria-invalid={invalid}
                aria-describedby={invalid ? errorId : undefined}
              />
              {invalid && <p id={errorId} role="alert" className="mt-1 text-xs text-danger">{error.message}</p>}
            </div>
          );
        })}
      </form>
    </DialogShell>
  );
}

export default memo(RollDieDialog);
