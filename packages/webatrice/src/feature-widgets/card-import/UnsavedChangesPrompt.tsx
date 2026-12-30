import { useEffect, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';

import { setLeaveGuard } from '@app/services';

import LossPrompt from './LossPrompt';

interface UnsavedChangesPromptProps {
  dirty: boolean;
  saving: boolean;
  title: string;
  message: string;
  keepLabel: string;
  discardLabel: string;
  /** Puts focus back where the player was editing. */
  onKeep: () => void;
  onDiscard: () => void;
}

/** While there are unsaved changes, asks before anything that goes through `askBeforeLeaving` loses them. */
const UnsavedChangesPrompt = ({
  dirty, saving, title, message, keepLabel, discardLabel, onKeep, onDiscard,
}: UnsavedChangesPromptProps) => {
  const [leaving, setLeaving] = useState<{ go: () => void; stay?: () => void } | null>(null);

  // What a running save will leave behind isn't known yet: an edit undone meanwhile would come back. So wait for it.
  const settled = !dirty && !saving;

  useLayoutEffect(() => setLeaveGuard((go, stay, afterSaving) => {
    if (settled) {
      go();
    } else if (!leaving || !afterSaving) {
      leaving?.stay?.();
      setLeaving({ go, stay });
    }
  }));

  useEffect(() => {
    if (leaving && settled) {
      setLeaving(null);
      leaving.go();
    }
  }, [leaving, settled]);

  // Both answers close the prompt first, so that focus is back in the window before they move it.
  const keep = () => {
    flushSync(() => setLeaving(null));
    leaving?.stay?.();
    onKeep();
  };
  const discard = () => {
    flushSync(() => {
      setLeaving(null);
      onDiscard();
    });
    leaving?.go();
  };

  return leaving && dirty && !saving ? (
    <LossPrompt
      title={title}
      message={message}
      cancelLabel={keepLabel}
      confirmLabel={discardLabel}
      onCancel={keep}
      onConfirm={discard}
    />
  ) : null;
};

export default UnsavedChangesPrompt;
