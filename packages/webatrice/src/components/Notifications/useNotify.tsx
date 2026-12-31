import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { isModalOpen } from '@app/hooks';
import { bindToSession, logNotification, notificationStore, showSystemNotification, type NotificationInput } from '@app/services';
import { usePushToast } from '../Toast';
import NotificationLead from './NotificationLead';
import NotificationToast from './NotificationToast';
import { actionLabel, entryBody, entryTitle, systemTitle } from './notificationText';
import { useOpenNotification } from './useOpenNotification';

export interface NotifyOptions {
  entry: NotificationInput;
  tag?: string;
  system: boolean;
  toast: boolean;
  /** The page already shows it, so a toast would only repeat it. */
  onScreen?: boolean;
  read?: boolean;
}

export type NotifyResult = 'system' | 'toast' | 'announced' | 'none';

export function useNotify(): (options: NotifyOptions) => NotifyResult {
  const { t } = useTranslation();
  const pushToast = usePushToast();
  const openNotification = useOpenNotification();

  return useCallback(({ entry, tag, system, toast, onScreen = false, read = false }: NotifyOptions): NotifyResult => {
    const id = logNotification(entry, read);
    const open = bindToSession(() => openNotification({ id, target: entry.target }));
    const title = entryTitle(t, entry);
    const body = entryBody(t, entry);

    if (system && showSystemNotification({ title: systemTitle(t, entry), body, tag, onClick: open })) {
      return 'system';
    }
    if (!toast) {
      return 'none';
    }
    const content = <NotificationToast title={body ? t('Notifications.toastTitle', { title }) : title} body={body} />;
    if (onScreen || notificationStore.getState().drawerOpen) {
      // An open dialog hides both the page and the drawer from screen readers.
      if (!isModalOpen()) {
        return 'none';
      }
      pushToast(content, { announceOnly: true, sessionScoped: true });
      return 'announced';
    }
    pushToast(
      content,
      {
        lead: <NotificationLead entry={entry} size={30} />,
        action: { label: actionLabel(t, entry.kind), onSelect: open },
        sessionScoped: true,
      },
    );
    return 'toast';
  }, [t, pushToast, openNotification]);
}
