import { useState } from 'react';

import { useReduxEffect } from '@app/hooks';
import { server } from '@cockatrice/datatrice';

export interface RequestPasswordResetForm {
  errorMessage: boolean;
  setErrorMessage: (v: boolean) => void;
  isMFA: boolean;
  setIsMFA: (v: boolean) => void;
}

export function useRequestPasswordResetForm(isCurrentRequest: () => boolean): RequestPasswordResetForm {
  const [errorMessage, setErrorMessage] = useState(false);
  const [isMFA, setIsMFA] = useState(false);

  useReduxEffect(() => {
    setErrorMessage(true);
  }, server.Types.RESET_PASSWORD_FAILED, []);

  useReduxEffect(() => {
    if (isCurrentRequest()) {
      setIsMFA(true);
    }
  }, server.Types.RESET_PASSWORD_CHALLENGE, []);

  return { errorMessage, setErrorMessage, isMFA, setIsMFA };
}
