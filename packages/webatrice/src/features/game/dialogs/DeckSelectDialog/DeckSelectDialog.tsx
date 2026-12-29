import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@app/components';
import { DialogShell } from '@app/dialogs';

import { useGameId } from '../../components/ui/GameIdContext';
import { useDeckSelectDialog } from './useDeckSelectDialog';

// Self-sources the active gameId from context and its own open state (derived in
// useDeckSelectDialog), so Game renders it propless. Deck selection is mandatory
// before a game starts, so the dialog has no backdrop-dismiss close handler — the
// user leaves via the in-dialog "Leave Game" button.
function DeckSelectDialog() {
  const { t } = useTranslation();
  const gameId = useGameId();
  const {
    isOpen,
    deckText,
    setDeckText,
    fileName,
    handleFilePicked,
    validationError,
    deckHash,
    isReady,
    canSubmit,
    canToggleReady,
    handleSubmitDeck,
    handleToggleReady,
    handleLeave,
  } = useDeckSelectDialog(gameId);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <DialogShell
      isOpen={isOpen}
      title={t('DeckSelectDialog.title')}
      maxWidth="max-w-xl"
      footer={(
        <>
          <Button className="mr-auto" variant="danger" onClick={handleLeave}>{t('DeckSelectDialog.leave')}</Button>
          <Button onClick={handleSubmitDeck} disabled={!canSubmit}>{t('DeckSelectDialog.submit')}</Button>
          <Button variant="primary" onClick={handleToggleReady} disabled={!canToggleReady}>
            {isReady ? t('DeckSelectDialog.unready') : t('DeckSelectDialog.ready')}
          </Button>
        </>
      )}
    >
      <p>{t('DeckSelectDialog.instructions')}</p>

      <div className="my-3 flex items-center gap-3">
        <input
          ref={fileInputRef}
          type="file"
          accept=".cod"
          aria-label={t('DeckSelectDialog.deckFile')}
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            handleFilePicked(file);
            e.target.value = '';
          }}
        />
        <Button size="sm" onClick={() => fileInputRef.current?.click()}>{t('DeckSelectDialog.chooseFile')}</Button>
        <span className="min-w-0 break-all font-mono text-xs text-text-muted">{fileName ?? t('DeckSelectDialog.noFile')}</span>
      </div>

      <p className="mb-1.5 text-center text-xs text-text-muted">{t('DeckSelectDialog.pasteDivider')}</p>

      <textarea
        className={[
          'min-h-[120px] w-full resize-y rounded-md border border-border-control bg-bg-elevated px-3 py-2 font-mono text-xs',
          'text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent',
        ].join(' ')}
        rows={10}
        value={deckText}
        onChange={(e) => setDeckText(e.target.value)}
        placeholder={t('DeckSelectDialog.deckListPlaceholder')}
        aria-label={t('DeckSelectDialog.deckList')}
      />

      {validationError != null && (
        <p role="alert" className="mt-2.5 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-danger">
          {validationError}
        </p>
      )}

      <p className="mt-2.5 break-all font-mono text-xs text-text-muted">
        {t('DeckSelectDialog.deckHash', { hash: deckHash.length > 0 ? deckHash : '—' })}
      </p>
    </DialogShell>
  );
}

export default DeckSelectDialog;
