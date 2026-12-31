import { useRef, useState } from 'react';

import { cardDatabaseService, type UnknownSetsAnswer } from '@app/services';

import { isStorageFull } from './cardDataError';

export type NewSetsError = 'failed' | 'storageFull' | 'storageFullPartly';

function errorFor(answer: UnknownSetsAnswer, error: unknown): NewSetsError {
  if (!isStorageFull(error)) {
    return 'failed';
  }
  // This answer takes two writes, so the sets can be enabled without the setting. The others take one.
  return answer === 'enable-always' ? 'storageFullPartly' : 'storageFull';
}

/** Saves the answer to the new-sets question. `answer` resolves to whether it was saved. */
export function useNewSetsAnswer(onSaved: () => void) {
  const [error, setError] = useState<NewSetsError | null>(null);
  const saving = useRef(false);

  const answer = async (choice: UnknownSetsAnswer): Promise<boolean> => {
    if (saving.current) {
      return false;
    }
    saving.current = true;
    setError(null);
    try {
      await cardDatabaseService.resolveUnknownSets(choice);
      onSaved();
      return true;
    } catch (e) {
      console.error('Could not save the answer about new sets', e);
      setError(errorFor(choice, e));
      return false;
    } finally {
      saving.current = false;
    }
  };

  return { error, answer, clearError: () => setError(null) };
}
