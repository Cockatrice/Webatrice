import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { buttonClass } from '@app/utils';

import DialogShell from '../DialogShell/DialogShell';

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  cancelDefault?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive = false,
  cancelDefault = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { t } = useTranslation();
  const messageId = useId();
  return (
    <DialogShell
      isOpen={isOpen}
      handleClose={onCancel}
      title={title}
      describedBy={messageId}
      footer={(
        <>
          <button
            type="button"
            data-autofocus={cancelDefault || undefined}
            onClick={onCancel}
            className={buttonClass({ variant: 'quiet' })}
          >
            {cancelLabel ?? t('Common.action.cancel')}
          </button>
          <button
            type="button"
            data-autofocus={!cancelDefault || undefined}
            onClick={onConfirm}
            className={buttonClass({ variant: destructive ? 'danger' : 'primary' })}
          >
            {confirmLabel}
          </button>
        </>
      )}
    >
      <p id={messageId} className="[overflow-wrap:anywhere]">{message}</p>
    </DialogShell>
  );
}

export default ConfirmDialog;
