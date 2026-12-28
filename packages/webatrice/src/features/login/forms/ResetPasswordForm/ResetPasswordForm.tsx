import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';

import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';

import { InputField } from '@app/components';
import { sameAccount, sameLoginHost } from '../credentialTarget';
import { KnownHosts } from '@app/feature-widgets/known-hosts';
import type { HostDTO } from '@app/services';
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
  const { errorMessage } = useResetPasswordForm();

  const { control, handleSubmit, getValues, setValue } = useForm<ResetPasswordFormValues>({
    defaultValues: {
      userName: userName ?? '',
      token: '',
      newPassword: '',
      passwordAgain: '',
      selectedHost: undefined as unknown as HostDTO,
    },
    resolver: zodResolver(buildResetPasswordFormSchema(t)),
  });

  const clearSecrets = () => {
    setValue('token', '');
    setValue('newPassword', '');
    setValue('passwordAgain', '');
  };

  const submit = handleSubmit(onSubmit);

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
          <div className='ResetPasswordForm-item'>
            <Typography color="error">{t('ResetPasswordForm.error')}</Typography>
          </div>
        )}
      </div>
      <Button className='ResetPasswordForm-submit rounded tall' color='primary' variant='contained' type='submit'>
        {t('ResetPasswordForm.label.reset')}
      </Button>
    </form>
  );
};

export default ResetPasswordForm;
