import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { buttonClass } from '@app/utils';

import DialogShell from '../DialogShell/DialogShell';
import { usePromptDialog } from './usePromptDialog';

export interface PromptDialogProps {
  isOpen: boolean;
  title: string;
  label: string;
  initialValue?: string;
  submitLabel?: string;
  helperText?: string;
  description?: string;
  placeholder?: string;
  type?: 'text' | 'number' | 'password';
  inputMode?: 'text' | 'numeric';
  selectOnFocus?: boolean;
  preview?: (value: string) => string | null;
  validate?: (value: string) => string | null;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}

function PromptDialog({
  isOpen,
  title,
  label,
  initialValue = '',
  submitLabel = 'OK',
  helperText,
  description,
  placeholder,
  type = 'text',
  inputMode,
  selectOnFocus = false,
  preview,
  validate,
  onSubmit,
  onCancel,
}: PromptDialogProps) {
  const { t } = useTranslation();
  const { value, error, handleChange, handleSubmit } = usePromptDialog({
    isOpen,
    initialValue,
    validate,
    onSubmit,
  });

  const formId = useId();
  const inputId = useId();
  const helpId = useId();
  const help = error ?? preview?.(value) ?? helperText;

  return (
    <DialogShell
      isOpen={isOpen}
      handleClose={onCancel}
      title={title}
      maxWidth="max-w-sm"
      footer={(
        <>
          <button type="button" onClick={onCancel} className={buttonClass({ variant: 'quiet' })}>
            {t('Common.action.cancel')}
          </button>
          <button type="submit" form={formId} className={buttonClass({ variant: 'primary' })}>{submitLabel}</button>
        </>
      )}
    >
      <form id={formId} onSubmit={handleSubmit} className="[overflow-wrap:anywhere]">
        {description && <p className="mb-3">{description}</p>}
        <label htmlFor={inputId} className="mb-1 block text-xs font-medium text-text-muted">{label}</label>
        <input
          id={inputId}
          data-autofocus
          value={value}
          type={type}
          inputMode={inputMode}
          placeholder={placeholder}
          onChange={(e) => handleChange(e.target.value)}
          onFocus={selectOnFocus ? (e) => e.target.select() : undefined}
          aria-invalid={error != null}
          aria-describedby={help ? helpId : undefined}
          className={[
            'w-full px-3 py-2 rounded-md text-sm text-text-primary bg-bg-elevated border transition-colors',
            'placeholder:text-text-muted focus:outline-hidden focus:ring-1 focus:border-accent focus:ring-accent',
            error ? 'border-danger' : 'border-border-control hover:border-text-muted',
          ].join(' ')}
        />
        {help && (
          <p
            key={error ? 'error' : 'help'}
            id={helpId}
            role={error ? 'alert' : undefined}
            className={`mt-1 text-xs ${error ? 'text-danger' : 'text-text-muted'}`}
          >
            {help}
          </p>
        )}
      </form>
    </DialogShell>
  );
}

export default PromptDialog;
