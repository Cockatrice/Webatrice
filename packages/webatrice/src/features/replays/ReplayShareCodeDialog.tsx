import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@app/components';
import { DialogShell } from '@app/dialogs';

export interface ReplayShareCodeDialogProps {
  code: string | null;
  onClose: () => void;
}

function ReplayShareCodeDialog({ code, onClose }: ReplayShareCodeDialogProps) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const messageId = useId();

  const copy = async () => {
    if (!code) {
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      // Clipboard permission denied: the code stays selectable in the dialog.
    }
  };

  const close = () => {
    setCopied(false);
    onClose();
  };

  return (
    <DialogShell
      isOpen={code != null}
      handleClose={close}
      title={t('Replays.share.codeTitle')}
      describedBy={messageId}
      footer={(
        <>
          <Button data-autofocus onClick={copy}>{copied ? t('Replays.share.copied') : t('Replays.share.copy')}</Button>
          <Button variant="primary" onClick={close}>{t('Replays.share.ok')}</Button>
        </>
      )}
    >
      <div id={messageId}>
        <p>{t('Replays.share.codeMessage')}</p>
        <code className="mt-2 block break-all text-text-primary" data-testid="replay-share-code">{code}</code>
      </div>
    </DialogShell>
  );
}

export default ReplayShareCodeDialog;
