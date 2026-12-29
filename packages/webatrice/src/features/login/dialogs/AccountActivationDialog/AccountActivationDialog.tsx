import { useTranslation } from 'react-i18next';

import { DialogShell } from '@app/dialogs';

import AccountActivationForm, { AccountActivationFormValues } from '../../forms/AccountActivationForm/AccountActivationForm';

interface AccountActivationDialogProps {
  isOpen: boolean;
  handleClose?: () => void;
  onSubmit: (values: AccountActivationFormValues) => void;
}

const AccountActivationDialog = ({ handleClose, isOpen, onSubmit }: AccountActivationDialogProps) => {
  const { t } = useTranslation();

  return (
    <DialogShell
      isOpen={isOpen}
      handleClose={handleClose}
      title={t('AccountActivationDialog.title')}
    >
      <div className="mb-5">
        <p>{t('AccountActivationDialog.subtitle1')}</p>
        <p>{t('AccountActivationDialog.subtitle2')}</p>
      </div>

      <AccountActivationForm onSubmit={onSubmit} />
    </DialogShell>
  );
};

export default AccountActivationDialog;
