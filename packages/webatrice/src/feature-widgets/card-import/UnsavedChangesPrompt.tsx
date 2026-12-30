import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  const [leaving, setLeaving] = useState(false);
  const pending = useRef<{ go: () => void; stay?: () => void } | null>(null);

  // A removal can take the form away before the prompt even renders. Cancel the unanswered request.
  useLayoutEffect(() => () => pending.current?.stay?.(), []);

  // What a running save will leave behind isn't known yet: an edit undone meanwhile would come back. So wait for it.
  const settled = !dirty && !saving;

  useLayoutEffect(() => setLeaveGuard((go, stay, afterSaving) => {
    if (settled) {
      go();
    } else if (!pending.current || !afterSaving) {
      pending.current?.stay?.();
      pending.current = { go, stay };
      setLeaving(true);
    }
  }));

  const closePrompt = () => {
    const request = pending.current;
    pending.current = null;
    setLeaving(false);
    return request;
  };

  useEffect(() => {
    if (leaving && settled) {
      closePrompt()?.go();
    }
  }, [leaving, settled]);

  // Both answers close the prompt first, so that focus is back in the window before they move it.
  const keep = () => {
    flushSync(closePrompt)?.stay?.();
    onKeep();
  };
  const discard = () => {
    flushSync(() => {
      onDiscard();
      return closePrompt();
    })?.go();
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
