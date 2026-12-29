import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import { Button, InputField } from '@app/components';
import { sameAccount, sameLoginHost } from '../credentialTarget';
import { KnownHosts } from '@app/feature-widgets/known-hosts';
import { useResetPasswordForm } from './useResetPasswordForm';

import {
  buildResetPasswordFormSchema,
  type ResetPasswordFormValues,
} from './resetPasswordFormSchema';
import './ResetPasswordForm.css';

export type { ResetPasswordFormValues };

interface ResetPasswordFormProps {
  onSubmit: (values: ResetPasswordFormValues) => void;
  userName?: string;
}

const ResetPasswordForm = ({ onSubmit, userName }: ResetPasswordFormProps) => {
  const { t } = useTranslation();
  const { errorMessage, setErrorMessage } = useResetPasswordForm();

  const { control, handleSubmit, getValues, setValue } = useForm({
    defaultValues: {
      userName: userName ?? '',
      token: '',
      newPassword: '',
      passwordAgain: '',
      selectedHost: undefined,
    },
    resolver: zodResolver(buildResetPasswordFormSchema(t)),
  });

  const clearSecrets = () => {
    setValue('token', '');
    setValue('newPassword', '');
    setValue('passwordAgain', '');
  };

  const submit = handleSubmit((values) => {
    setErrorMessage(false);
    onSubmit(values);
  });

  return (
    <form className='ResetPasswordForm' onSubmit={submit}>
      <div className='ResetPasswordForm-items'>
        <div className='ResetPasswordForm-item'>
          <Controller
            name='userName'
            control={control}
            render={({ field, fieldState }) => (
              <InputField
                {...field}
                onChange={event => {
                  if (!sameAccount(field.value, event.target.value)) {
                    clearSecrets();
                  }
                  field.onChange(event);
                }}
                label={t('Common.label.username')}
                autoComplete='username'
                readOnly={Boolean(userName)}
                error={fieldState.error?.message}
                touched={fieldState.isTouched}
              />
            )}
          />
        </div>
        <div className='ResetPasswordForm-item'>
          <Controller
            name='token'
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
        <div className='ResetPasswordForm-item'>
          <Controller
            name='newPassword'
            control={control}
            render={({ field, fieldState }) => (
              <InputField
                {...field}
                label={t('Common.label.password')}
                type='password'
                autoComplete='new-password'
                error={fieldState.error?.message}
                touched={fieldState.isTouched}
              />
            )}
          />
        </div>
        <div className='ResetPasswordForm-item'>
          <Controller
            name='passwordAgain'
            control={control}
            render={({ field, fieldState }) => (
              <InputField
                {...field}
                label={t('Common.label.passwordAgain')}
                type='password'
                autoComplete='new-password'
                error={fieldState.error?.message}
                touched={fieldState.isTouched}
              />
            )}
          />
        </div>
        <div className='ResetPasswordForm-item'>
          <Controller
            name='selectedHost'
            control={control}
            render={({ field, fieldState }) => (
              <KnownHosts
                value={field.value}
                onChange={host => {
                  if (!sameLoginHost(getValues('selectedHost'), host)) {
                    clearSecrets();
                  }
                  field.onChange(host);
                }}
                error={fieldState.error?.message}
                touched={fieldState.isTouched}
                disabled
              />
            )}
          />
        </div>

        {errorMessage && (
          <p role="alert" className="ResetPasswordForm-item text-danger">{t('ResetPasswordForm.error')}</p>
        )}
      </div>
      <Button type="submit" variant="primary" className="w-full">
        {t('ResetPasswordForm.label.reset')}
      </Button>
    </form>
  );
};

export default ResetPasswordForm;
