import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from 'react-redux';
import type { Store } from '@reduxjs/toolkit';
import { useTranslation } from 'react-i18next';

import { usePushToast, useToast } from '@app/components';
import { useFireOnce, useReduxEffect } from '@app/hooks';
import { forgetPassword, useKnownHosts } from '@app/feature-widgets/known-hosts';
import { useWebClient } from '@cockatrice/datatrice/react';
import { server, withLoginCredential } from '@cockatrice/datatrice';
import type { Host } from '@app/types';
import { type RootState, useAppSelector } from '@app/store';
import { getHostKey, getHostPort } from '@app/utils';
import { WebsocketTypes } from '@cockatrice/sockatrice/types';
import { Response_ResponseCode } from '@cockatrice/sockatrice/generated';

import type { LoginFormValues } from './forms/LoginForm/LoginForm';
import type { RegisterFormValues } from './forms/RegisterForm/RegisterForm';
import type { RequestPasswordResetFormValues } from './forms/RequestPasswordResetForm/RequestPasswordResetForm';
import type { ResetPasswordFormValues } from './forms/ResetPasswordForm/ResetPasswordForm';
import { matchesLoginEndpoint, sameAccount, sameLoginHost } from './forms/credentialTarget';
import { loginAttempt, useLoginAttemptFailed } from './loginAttempt';
import { loginFailureMessage } from './loginFailureMessage';
import { useAutoLogin } from './useAutoLogin';
import { persistLoginCredentials } from './persistLoginCredentials';
import { autoLoginGate } from '../../services/session/autoLoginGate';

export interface LoginDialogState {
  passwordResetRequestDialog: boolean;
  resetPasswordDialog: boolean;
  registrationDialog: boolean;
  activationDialog: boolean;
}

export interface Login {
  description: string | undefined;
  passwordChangeRequired: boolean;
  loginFailed: boolean;
  isConnected: boolean;
  dialogState: LoginDialogState;
  userToResetPassword: string | null;
  submitButtonDisabled: boolean;
  handleLogin: (form: LoginFormValues) => void;
  showDescription: () => boolean;
  handleRegistrationDialogSubmit: (form: RegisterFormValues) => void;
  handleAccountActivationDialogSubmit: (args: { token: string }) => void;
  handleRequestPasswordResetDialogSubmit: (form: RequestPasswordResetFormValues) => void;
  handleResetPasswordDialogSubmit: (form: ResetPasswordFormValues) => void;
  skipTokenRequest: (userName: string) => void;
  closeRequestPasswordResetDialog: () => void;
  openRequestPasswordResetDialog: () => void;
  closeResetPasswordDialog: () => void;
  closeRegistrationDialog: () => void;
  openRegistrationDialog: () => void;
  closeActivateAccountDialog: () => void;
}

const LOCAL_LOGIN_FAILURE_KEYS: Record<WebsocketTypes.LocalLoginFailure, string> = {
  passwordRequired: 'Login.status.passwordRequired',
  authenticationUnsupported: 'Login.status.authenticationUnsupported',
  authenticationDowngrade: 'Login.status.authenticationDowngrade',
};

function forgetOnResetSuccess(
  store: Store<RootState>, target: Pick<Host, 'host' | 'port'>, userName: string, onFailure: () => void,
) {
  const unsubscribe = store.subscribe(() => {
    // DISCONNECTED precedes a successful reset. A separate probe can also report
    // connectUnreachable while the command socket is still waiting for its reply.
    const { type } = store.getState().action;
    if (type === server.Types.RESET_PASSWORD_SUCCESS) {
      unsubscribe();
      void forgetPassword(target, userName).catch(onFailure);
    } else if (type === server.Types.RESET_PASSWORD_FAILED || type === server.Types.CONNECTION_ATTEMPTED
      || type === server.Types.CONNECTION_FAILED) {
      unsubscribe();
    }
  });
}

export function useLogin(): Login {
  const rawDescription = useAppSelector((s) => server.Selectors.getDescription(s));
  const isConnected = useAppSelector(server.Selectors.getIsConnected);
  const connectionAttemptMade = useAppSelector(server.Selectors.getConnectionAttemptMade);
  const connectUnreachable = useAppSelector(server.Selectors.getConnectUnreachable);
  const loginFailureCode = useAppSelector(server.Selectors.getLoginFailureCode);
  const loginDeniedEndTime = useAppSelector(server.Selectors.getLoginDeniedEndTime);
  const loginDeniedReason = useAppSelector(server.Selectors.getLoginDeniedReason);
  const loginMissingFeatures = useAppSelector(server.Selectors.getLoginMissingFeatures);
  const loginLocalFailure = useAppSelector(server.Selectors.getLoginLocalFailure);
  const webClient = useWebClient();
  const store = useStore<RootState>();
  const { t } = useTranslation();
  const pushToast = usePushToast();
  const onForgetFailed = () => pushToast(t('KnownHosts.forgetFailed'), { severity: 'warning' });

  const knownHosts = useKnownHosts();
  const selectedHost = knownHosts.value?.selectedHost;
  const passwordChangeRequired =
    !isConnected && loginFailureCode === Response_ResponseCode.RespPasswordChangeRequired;
  let description = rawDescription;
  if (!isConnected && connectUnreachable) {
    description = t('Login.status.serverUnreachable');
  } else if (!isConnected && loginLocalFailure) {
    description = t(loginLocalFailure === 'authenticationDowngrade' && selectedHost?.supportsHashedPassword === false
      ? 'Login.status.directPassword' : LOCAL_LOGIN_FAILURE_KEYS[loginLocalFailure]);
  } else if (!isConnected && loginFailureCode !== null) {
    description = loginFailureMessage(t, {
      code: loginFailureCode,
      deniedEndTime: loginDeniedEndTime,
      deniedReason: loginDeniedReason,
      missingFeatures: loginMissingFeatures,
    });
  }

  const [pendingActivationOptions, setPendingActivationOptions] =
    useState<WebsocketTypes.PendingActivationContext | null>(null);

  const rememberLoginRef = useRef<{
    selectedHost: Host; userName: string; password?: string; remember?: boolean;
  } | null>(null);
  const pendingActivationPasswordRef = useRef<string | undefined>(undefined);
  const attemptFailed = useLoginAttemptFailed(selectedHost ? getHostKey(selectedHost) : null);
  const loginFailed = !isConnected && attemptFailed;
  const [dialogState, setDialogState] = useState<LoginDialogState>({
    passwordResetRequestDialog: false,
    resetPasswordDialog: false,
    registrationDialog: false,
    activationDialog: false,
  });
  const [userToResetPassword, setUserToResetPassword] = useState<string | null>(null);
  const resetTarget = useRef<{ host: Pick<Host, 'id' | 'host' | 'port'>; userName: string } | null>(null);
  useEffect(() => {
    if (resetTarget.current && !sameLoginHost(resetTarget.current.host, selectedHost)) {
      resetTarget.current = null;
    }
  }, [selectedHost]);

  const passwordResetToast = useToast({
    key: 'password-reset-success',
    children: t('Login.toasts.passwordResetSuccessToast'),
  });
  const registrationToast = useToast({
    key: 'registration-success',
    children: t('RegisterForm.toast.registerSuccess'),
  });
  const accountActivatedToast = useToast({
    key: 'account-activation-success',
    children: t('Login.toasts.accountActivationSuccess'),
  });

  const closeRequestPasswordResetDialog = () => {
    resetTarget.current = null;
    setDialogState((s) => ({ ...s, passwordResetRequestDialog: false }));
  };

  const openRequestPasswordResetDialog = () => {
    resetTarget.current = null;
    setDialogState((s) => ({ ...s, passwordResetRequestDialog: true }));
  };

  const closeResetPasswordDialog = () => {
    resetTarget.current = null;
    setDialogState((s) => ({ ...s, resetPasswordDialog: false }));
  };

  const closeRegistrationDialog = () => {
    if (rememberLoginRef.current?.remember === undefined) {
      rememberLoginRef.current = null;
    }
    setDialogState((s) => ({ ...s, registrationDialog: false }));
  };

  const openRegistrationDialog = () => {
    setDialogState((s) => ({ ...s, registrationDialog: true }));
  };

  const closeActivateAccountDialog = () => {
    pendingActivationPasswordRef.current = undefined;
    setDialogState((s) => ({ ...s, activationDialog: false }));
  };

  const openActivateAccountDialog = () => {
    setDialogState((s) => ({ ...s, activationDialog: true }));
  };

  useReduxEffect(() => {
    const requested = resetTarget.current;
    if (!requested || !sameLoginHost(requested.host, selectedHost)) {
      return;
    }
    setUserToResetPassword(requested.userName);
    setDialogState(s => ({ ...s, passwordResetRequestDialog: false, resetPasswordDialog: true }));
  }, server.Types.RESET_PASSWORD_REQUESTED, []);

  useReduxEffect(() => {
    registrationToast.openToast();
    closeRegistrationDialog();
  }, server.Types.REGISTRATION_SUCCESS, []);

  useReduxEffect(() => {
    closeRequestPasswordResetDialog();
    closeResetPasswordDialog();
    closeRegistrationDialog();
    closeActivateAccountDialog();
  }, server.Types.CONNECTION_FAILED, []);

  useReduxEffect(() => {
    passwordResetToast.openToast();
    closeResetPasswordDialog();
  }, server.Types.RESET_PASSWORD_SUCCESS, []);

  useReduxEffect(() => {
    if (pendingActivationPasswordRef.current) {
      accountActivatedToast.openToast();
    } else {
      pushToast(t('Login.toasts.activationSignIn'), { severity: 'success' });
    }
    closeActivateAccountDialog();
    setPendingActivationOptions(null);
  }, server.Types.ACCOUNT_ACTIVATION_SUCCESS, []);

  useReduxEffect<{ options: WebsocketTypes.PendingActivationContext }>(({ payload: { options } }) => {
    setPendingActivationOptions(options);
    const attempt = rememberLoginRef.current;
    pendingActivationPasswordRef.current = attempt && attempt.selectedHost.host === options.host
      && attempt.selectedHost.port === options.port && sameAccount(attempt.userName, options.userName)
      ? attempt.password || undefined : undefined;
    closeRegistrationDialog();
    openActivateAccountDialog();
  }, server.Types.ACCOUNT_AWAITING_ACTIVATION, []);

  const onSubmitLogin = useCallback((loginForm: LoginFormValues) => {
    autoLoginGate.hasChecked = true;
    const { userName, password, selectedHost, remember } = loginForm;

    const options: Omit<WebsocketTypes.LoginConnectOptions, 'reason'> = {
      ...getHostPort(selectedHost),
      userName,
      password,
    };

    const storedCredential = selectedHost.hashedPassword;
    const savedAccount = sameAccount(selectedHost.userName, userName);
    const savedVerifier = savedAccount && storedCredential?.startsWith('$scrypt$');
    // A probe can turn off saving. Only the user can allow a weaker sign-in.
    if (savedAccount) {
      if (savedVerifier && !remember && password && loginForm.allowWeakerSignIn) {
        options.requirePasswordHash = loginForm.allowWeakerSignIn === 'legacyHash';
      } else if (savedVerifier || (remember && !password)) {
        options.hashedPassword = storedCredential;
      }
    }

    webClient.request.authentication.login(options);
    // The connect dispatch is synchronous. Only a later connection can supersede this one.
    // Activation reconnects, so never reuse consent to downgrade a saved verifier.
    rememberLoginRef.current = {
      userName, selectedHost: { ...selectedHost }, remember,
      password: savedVerifier ? undefined : password,
    };
    loginAttempt.started(getHostKey(selectedHost));
  }, [webClient]);

  const [submitButtonDisabled, resetSubmitButton, handleLogin] = useFireOnce(onSubmitLogin);

  useReduxEffect(() => {
    if (rememberLoginRef.current?.remember !== undefined) {
      resetSubmitButton();
      loginAttempt.reset();
      autoLoginGate.inFlight = false;
    }
    rememberLoginRef.current = null;
  }, server.Types.CONNECTION_ATTEMPTED, []);

  useReduxEffect(() => {
    resetSubmitButton();
    loginAttempt.failed();
    // DISCONNECTED can be followed synchronously by ACCOUNT_AWAITING_ACTIVATION.
    // Keep the typed password just long enough for that handoff.
    const attempt = rememberLoginRef.current;
    if (attempt) {
      queueMicrotask(() => {
        if (rememberLoginRef.current === attempt) {
          rememberLoginRef.current = null;
        }
      });
    }
  }, [server.Types.CONNECTION_FAILED, server.Types.LOGIN_FAILED, server.Types.DISCONNECTED], []);

  useReduxEffect<{ loginId: number }>(({ payload: { loginId } }) => {
    const loginForm = rememberLoginRef.current;
    if (loginForm?.remember !== undefined && matchesLoginEndpoint(loginForm.selectedHost, webClient.socket.target)
      && sameAccount(loginForm.userName, server.Selectors.getUser(store.getState())?.name)) {
      withLoginCredential(store, loginId, credential => {
        void persistLoginCredentials(credential, {
          selectedHost: loginForm.selectedHost, userName: loginForm.userName, remember: loginForm.remember,
        }, knownHosts.update)?.catch(() => {
          if (!loginForm.remember && loginForm.selectedHost.hashedPassword) {
            onForgetFailed();
          }
        });
      });
    }
    rememberLoginRef.current = null;
    loginAttempt.succeeded();
  }, server.Types.LOGIN_SUCCESSFUL, []);

  useAutoLogin(handleLogin, connectionAttemptMade);

  const showDescription = () => {
    return Boolean(!isConnected && description?.length);
  };

  const handleRegistrationDialogSubmit = (registerForm: RegisterFormValues) => {
    const { userName, password, email, country, realName, selectedHost } = registerForm;

    webClient.request.authentication.register({
      ...getHostPort(selectedHost),
      userName,
      password,
      email,
      country: country.toLowerCase(),
      realName,
    });
    rememberLoginRef.current = { userName, password, selectedHost: { ...selectedHost } };
  };

  const handleAccountActivationDialogSubmit = ({ token }: { token: string }) => {
    if (!pendingActivationOptions) {
      return;
    }
    webClient.request.authentication.activateAccount({
      host: pendingActivationOptions.host,
      port: pendingActivationOptions.port,
      userName: pendingActivationOptions.userName,
      token,
      password: pendingActivationPasswordRef.current,
    });
  };

  const handleRequestPasswordResetDialogSubmit = (form: RequestPasswordResetFormValues) => {
    const { userName, email, selectedHost } = form;
    const { host, port } = getHostPort(selectedHost);

    if (email) {
      const requested = resetTarget.current;
      if (!requested || !sameLoginHost(requested.host, selectedHost) || !sameAccount(requested.userName, userName)) {
        closeRequestPasswordResetDialog();
        return;
      }
      webClient.request.authentication.resetPasswordChallenge({ userName, email, host, port });
    } else {
      resetTarget.current = { host: { id: selectedHost.id, host, port }, userName };
      webClient.request.authentication.resetPasswordRequest({ userName, host, port });
    }
  };

  const handleResetPasswordDialogSubmit = ({
    userName,
    token,
    newPassword,
    selectedHost,
  }: ResetPasswordFormValues) => {
    const requested = resetTarget.current;
    if (!requested || !sameLoginHost(requested.host, selectedHost)
      || (requested.userName && !sameAccount(requested.userName, userName))) {
      closeResetPasswordDialog();
      return;
    }
    const { host, port } = requested.host;
    webClient.request.authentication.resetPassword({ userName, token, newPassword, host, port });
    // The reset may complete after the dialog or even this route has closed.
    // A new connect supersedes it. Do not retain the token or password here.
    forgetOnResetSuccess(store, { host, port }, userName, onForgetFailed);
  };

  const skipTokenRequest = (userName: string) => {
    if (!selectedHost) {
      return;
    }
    resetTarget.current = { host: { id: selectedHost.id, ...getHostPort(selectedHost) }, userName };
    setUserToResetPassword(userName);

    setDialogState((s) => ({
      ...s,
      passwordResetRequestDialog: false,
      resetPasswordDialog: true,
    }));
  };

  return {
    description,
    passwordChangeRequired,
    loginFailed,
    isConnected,
    dialogState,
    userToResetPassword,
    submitButtonDisabled,
    handleLogin,
    showDescription,
    handleRegistrationDialogSubmit,
    handleAccountActivationDialogSubmit,
    handleRequestPasswordResetDialogSubmit,
    handleResetPasswordDialogSubmit,
    skipTokenRequest,
    closeRequestPasswordResetDialog,
    openRequestPasswordResetDialog,
    closeResetPasswordDialog,
    closeRegistrationDialog,
    openRegistrationDialog,
    closeActivateAccountDialog,
  };
}
