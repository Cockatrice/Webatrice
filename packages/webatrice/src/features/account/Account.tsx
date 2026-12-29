import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { server, ServerCapability } from '@cockatrice/datatrice';
import { AuthGuard, Button, LanguageDropdown, Panel, UserRows } from '@app/components';
import { useAppSelector } from '@app/store';
import { RouteEnum } from '@app/types';
import { Layout } from '@app/feature-wrappers/layout';

import AddUserForm from './AddUserForm';
import { ChangeAvatarDialog, ChangePasswordDialog, EditUserDialog } from './dialogs';
import { useAccount } from './useAccount';
import { formatAccountAge, formatUserLevel } from '@app/utils';

type AccountDialog = 'edit' | 'password' | 'avatar';

const Account = () => {
  const { t, i18n } = useTranslation();
  const [openDialog, setOpenDialog] = useState<AccountDialog | null>(null);
  const closeDialog = () => setOpenDialog(null);
  const {
    buddyList,
    ignoreList,
    serverName,
    serverVersion,
    user,
    avatarUrl,
    handleAddToBuddies,
    handleAddToIgnore,
    handleDisconnect,
  } = useAccount();
  const { country, realName, name, userLevel, accountageSecs, privlevel } = user || {};
  const navigate = useNavigate();
  const reportsSupported = useAppSelector((state) => server.Selectors.supports(state, ServerCapability.REPORTS));

  return (
    <Layout className="flex gap-2 p-2">
      <AuthGuard />
      <Panel
        title={<span className="whitespace-normal">{t('Account.buddies.online', { total: buddyList.length })}</span>}
        flush
        className="flex-1"
        bodyClassName="flex flex-col"
      >
        <UserRows users={buddyList} empty="" />
        <AddUserForm label={t('Account.buddies.add')} onSubmit={handleAddToBuddies} />
      </Panel>
      <Panel
        title={<span className="whitespace-normal">{t('Account.ignored.online', { total: ignoreList.length })}</span>}
        flush
        className="flex-1"
        bodyClassName="flex flex-col"
      >
        <UserRows users={ignoreList} empty="" />
        <AddUserForm label={t('Account.ignored.add')} onSubmit={handleAddToIgnore} />
      </Panel>
      <div className="scrollable flex min-w-0 flex-1 flex-col gap-2">
        <Panel className="shrink-0" bodyClassName="flex flex-col items-center gap-2.5 text-center">
          {avatarUrl && <img className="w-full" src={avatarUrl} alt={name} />}
          <p><strong>{name}</strong></p>
          <p>{t('Account.details.location', { country: country?.toUpperCase() ?? '' })}</p>
          <p>{t('Account.details.userLevel', { userLevel: user ? formatUserLevel(t, userLevel, privlevel) : '' })}</p>
          <p>{t('Account.details.accountAge', {
            accountAge: user ? formatAccountAge(t, accountageSecs, userLevel, i18n.language) : '',
          })}</p>
          <p>{t('Account.details.realName', { realName: realName ?? '' })}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button size="sm" variant="primary" onClick={() => setOpenDialog('edit')}>
              {t('Account.action.edit')}
            </Button>
            <Button size="sm" variant="primary" onClick={() => setOpenDialog('password')}>
              {t('Account.action.changePassword')}
            </Button>
            <Button size="sm" variant="primary" onClick={() => setOpenDialog('avatar')}>
              {t('Account.action.changeAvatar')}
            </Button>
          </div>
          <EditUserDialog isOpen={openDialog === 'edit'} handleClose={closeDialog} />
          <ChangePasswordDialog isOpen={openDialog === 'password'} handleClose={closeDialog} />
          <ChangeAvatarDialog isOpen={openDialog === 'avatar'} handleClose={closeDialog} />
          {reportsSupported && (
            <Button size="sm" onClick={() => navigate(RouteEnum.MY_REPORTS)}>
              {t('Reports.mine.title')}
            </Button>
          )}
        </Panel>
        <Panel className="shrink-0" bodyClassName="flex flex-col items-center gap-2.5 text-center">
          <p>{t('Account.server.name', { serverName })}</p>
          <p>{t('Account.server.version', { serverVersion })}</p>
          <Button variant="primary" onClick={handleDisconnect}>
            {t('Common.disconnect')}
          </Button>
          <LanguageDropdown />
        </Panel>
      </div>
    </Layout>
  );
};

export default Account;
