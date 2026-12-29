import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, AlertTriangle, Info } from 'lucide-react';

import { buttonClass } from '@app/utils';

import DialogShell from '../DialogShell/DialogShell';

export type AlertDialogSeverity = 'error' | 'warning' | 'info';

const SEVERITY = {
  error: { Icon: AlertCircle, color: 'text-danger' },
  warning: { Icon: AlertTriangle, color: 'text-warning' },
  info: { Icon: Info, color: 'text-info' },
};

export interface AlertDialogNotice {
  title: string;
  message: string;
  severity: AlertDialogSeverity;
}

export interface AlertDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  details?: string;
  buttonLabel?: string;
  severity?: AlertDialogSeverity;
  onDismiss: () => void;
}

function AlertDialog({
  isOpen,
  title,
  message,
  details,
  buttonLabel = 'OK',
  severity = 'error',
  onDismiss,
}: AlertDialogProps) {
  const { t } = useTranslation();
  const messageId = useId();
  const { Icon, color } = SEVERITY[severity];
  return (
    <DialogShell
      isOpen={isOpen}
      handleClose={onDismiss}
      title={title}
      describedBy={messageId}
      footer={(
        <button type="button" data-autofocus onClick={onDismiss} className={buttonClass({ variant: 'primary' })}>
          {buttonLabel}
        </button>
      )}
    >
      <div className="flex items-start gap-3 [overflow-wrap:anywhere]">
        <Icon size={18} className={`mt-0.5 shrink-0 ${color}`} aria-hidden />
        <div className="min-w-0 flex-1 whitespace-pre-line">
          <p id={messageId}>{message}</p>
          {details && (
            <details key={details} className="mt-3">
              <summary className="cursor-pointer">{t('AlertDialog.details')}</summary>
              <p className="mt-1">{details}</p>
            </details>
          )}
        </div>
      </div>
    </DialogShell>
  );
}

export default AlertDialog;
