import { useRef, type ComponentProps } from 'react';

import { ConfirmDialog } from '@app/dialogs';

type LossPromptProps = Omit<ComponentProps<typeof ConfirmDialog>, 'isOpen' | 'destructive' | 'cancelDefault'>;

/** Asks before something is lost. The second half of a double-click that opened it can't answer or dismiss it. */
const LossPrompt = (props: LossPromptProps) => {
  const pressed = useRef(false);

  return (
    <div
      className="contents"
      onMouseDownCapture={(e) => {
        if (e.detail > 1 && !pressed.current) {
          e.preventDefault(); // Keeps focus on the safe answer.
        } else {
          pressed.current = true;
        }
      }}
      onClickCapture={(e) => {
        if (e.detail > 1 && !pressed.current) {
          e.stopPropagation();
        }
      }}
    >
      <ConfirmDialog isOpen destructive cancelDefault {...props} />
    </div>
  );
};

export default LossPrompt;
