import { useForm, Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { Button, InputField } from '@app/components';

interface AddUserFormValues {
  userName: string;
}

interface AddUserFormProps {
  label: string;
  onSubmit: (values: AddUserFormValues) => void;
}

const AddUserForm = ({ label, onSubmit }: AddUserFormProps) => {
  const { t } = useTranslation();
  const { control, handleSubmit, reset } = useForm<AddUserFormValues>({
    defaultValues: { userName: '' },
  });

  return (
    <form
      className="flex items-end gap-2 border-t border-border-subtle p-pad"
      onSubmit={handleSubmit((values) => {
        onSubmit(values);
        reset();
      })}
    >
      <div className="min-w-0 flex-1">
        <Controller
          name="userName"
          control={control}
          render={({ field, fieldState }) => (
            <InputField
              {...field}
              label={label}
              error={fieldState.error?.message}
              touched={fieldState.isTouched}
            />
          )}
        />
      </div>
      <Button type="submit" variant="primary">{t('Account.addUser.submit')}</Button>
    </form>
  );
};

export default AddUserForm;
