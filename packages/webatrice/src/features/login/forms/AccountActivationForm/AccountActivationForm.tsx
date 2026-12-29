import { useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import { Button, InputField } from '@app/components';
import { useCommandFailureMessage, useReduxEffect } from '@app/hooks';
import { server } from '@cockatrice/datatrice';
import type { WebsocketTypes } from '@cockatrice/sockatrice/types';

import {
  buildAccountActivationFormSchema,
  type AccountActivationFormValues,
} from './accountActivationFormSchema';
import './AccountActivationForm.css';

export type { AccountActivationFormValues };

interface AccountActivationFormProps {
  onSubmit: (values: AccountActivationFormValues) => void;
}

const AccountActivationForm = ({ onSubmit }: AccountActivationFormProps) => {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { t } = useTranslation();
  const failureMessage = useCommandFailureMessage();

  useReduxEffect<{ failure: WebsocketTypes.CommandFailure } | undefined>(({ payload }) => {
    setErrorMessage(failureMessage(payload?.failure, t('AccountActivationForm.error.failed')));
  }, server.Types.ACCOUNT_ACTIVATION_FAILED, [failureMessage, t]);

  const { control, handleSubmit } = useForm<AccountActivationFormValues>({
    defaultValues: { token: '' },
    resolver: zodResolver(buildAccountActivationFormSchema(t)),
  });

  const submit = handleSubmit((values) => {
    setErrorMessage(null);
    onSubmit(values);
  });

  return (
    <form className="AccountActivationForm" onSubmit={submit}>
      <div className="AccountActivationForm-item">
        <Controller
          name="token"
          control={control}
          render={({ field, fieldState }) => (
            <InputField
              {...field}
              label={t('Common.label.token')}
              error={fieldState.error?.message}
              touched={fieldState.isTouched}
            />
          )}
        />
      </div>

      {errorMessage && (
        <p role="alert" className="AccountActivationForm-item text-danger">{errorMessage}</p>
      )}

      <Button type="submit" variant="primary" className="w-full">
        {t('AccountActivationForm.label.activate')}
      </Button>
    </form>
  );
};

export default AccountActivationForm;
