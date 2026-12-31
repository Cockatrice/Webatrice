import { useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { DialogNoticeContext, isOverToast, useDialogFocus, useDialogReturnFocus } from '@app/hooks';
import { cx } from '@app/utils';

export interface DeckDialogFrameProps {
  onClose: () => void;
  titleId: string;
  descriptionId?: string;
  role?: 'dialog' | 'alertdialog';
  onEscape?: () => void;
  children: ReactNode;
}

export function DeckDialogFrame({
  onClose,
  titleId,
  descriptionId,
  role = 'dialog',
  onEscape = onClose,
  children,
}: DeckDialogFrameProps) {
  const notice = useContext(DialogNoticeContext);
  const returnFocusTo = useDialogReturnFocus();
  const { getDialogProps } = useDialogFocus({ isOpen: true, isolate: true, onEscape, returnFocusTo });

  return createPortal(
    <div
      {...getDialogProps()}
      data-modal-layer
      className={cx(
        'fixed inset-0 z-50 flex items-center justify-center px-4 focus:outline-hidden',
        notice && 'flex-col gap-2 py-4',
      )}
      role={role}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onSubmit={(e) => e.stopPropagation()}
    >
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-xs"
        onClick={(event) => {
          if (!isOverToast(event)) {
            onClose();
          }
        }}
        aria-hidden
      />
      {children}
      {notice && (
        <div className="relative z-10 max-w-md shrink-0 rounded-ui border border-border-strong bg-bg-surface px-4 py-2 text-sm">
          {notice}
        </div>
      )}
    </div>,
    document.body,
  );
}
