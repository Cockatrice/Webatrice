import { useState } from 'react';
import type { UseFormGetValues, UseFormSetValue } from 'react-hook-form';

import { LoadingState, useSettings } from '@app/hooks';
import { useKnownHosts } from '@app/feature-widgets/known-hosts';
import { HostDTO } from '@app/services';

import { sameAccount } from '../credentialTarget';
import type { LoginFormValues } from './loginFormSchema';

export interface LoginFormBody {
  selectedHost: HostDTO | undefined;
  useStoredPasswordLabel: boolean;
  setUseStoredPasswordLabel: (v: boolean) => void;
  onSelectedHostChange: (host: HostDTO | undefined) => void;
  onUserNameChange: (userName: string | undefined) => void;
  onRememberChange: (checked: boolean) => void;
  onUserToggleAutoConnect: (checked: boolean, fieldOnChange: (v: boolean) => void) => void;
  passwordFieldBlur: () => void;
}

interface UseLoginFormBodyArgs {
  setValue: UseFormSetValue<LoginFormValues>;
  getValues: UseFormGetValues<LoginFormValues>;
}

export function useLoginFormBody({ setValue, getValues }: UseLoginFormBodyArgs): LoginFormBody {
  const settings = useSettings();
  const hosts = useKnownHosts();

  const selectedHost = hosts.status === LoadingState.READY ? hosts.value?.selectedHost : undefined;

  const [useStoredPasswordLabel, setUseStoredPasswordLabel] = useState(false);

  const canUseStoredPassword = (remember: boolean, password: string | undefined) =>
    Boolean(remember && selectedHost?.hashedPassword && !password
      && sameAccount(selectedHost.userName, getValues().userName));

  const togglePasswordLabel = (on: boolean) => setUseStoredPasswordLabel(on);

  // @critical Host-sync touches persisted autoConnect ONLY when switching to a proven-naked host
  // (supportsHashedPassword === false). `undefined` capability leaves the preference alone.
  const onSelectedHostChange = (host: HostDTO | undefined) => {
    if (!host) {
      return;
    }
    const nakedServer = host.supportsHashedPassword === false;
    setValue('userName', host.userName ?? '');
    setValue('password', '');
    setValue('remember', !nakedServer && Boolean(host.remember));
    togglePasswordLabel(!nakedServer && Boolean(host.remember && host.userName && host.hashedPassword));

    if (nakedServer) {
      setValue('autoConnect', false);
      if (settings.status === LoadingState.READY && settings.value?.autoConnect) {
        void settings.update({ autoConnect: false });
      }
    }
  };

  const onUserNameChange = (userName: string | undefined) => {
    const current = getValues();
    if (sameAccount(current.userName, userName)) {
      return;
    }
    setValue('password', '');
    togglePasswordLabel(Boolean(current.remember && selectedHost?.hashedPassword
      && sameAccount(selectedHost.userName, userName)));
  };

  const onRememberChange = (checked: boolean) => {
    // @critical Writes form-only, never to persisted setting — "remember" toggle isn't a preference edit.
    const { autoConnect, password } = getValues();
    if (!checked && autoConnect) {
      setValue('autoConnect', false);
    }

    togglePasswordLabel(canUseStoredPassword(checked, password));
  };

  // @critical Sole persist path for autoConnect; must be wired to native onChange (no setValue watcher) to keep form writes out of Dexie.
  const onUserToggleAutoConnect = (checked: boolean, fieldOnChange: (v: boolean) => void) => {
    fieldOnChange(checked);

    if (settings.status === LoadingState.READY) {
      void settings.update({ autoConnect: checked });
    }

    const { remember } = getValues();
    if (checked && !remember) {
      setValue('remember', true);
    }
  };

  const passwordFieldBlur = () => {
    const { remember, password } = getValues();
    togglePasswordLabel(canUseStoredPassword(remember, password));
  };

  return {
    selectedHost,
    useStoredPasswordLabel,
    setUseStoredPasswordLabel,
    onSelectedHostChange,
    onUserNameChange,
    onRememberChange,
    onUserToggleAutoConnect,
    passwordFieldBlur,
  };
}
