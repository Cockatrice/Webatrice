import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@app/components';
import type { CardSource } from '@app/services';

import { focusIsLost } from './focusIsLost';
import LossPrompt from './LossPrompt';
import NewSetsPrompt, { type NewSetsChoice } from './NewSetsPrompt';
import Notice from './Notice';
import Spinner from './Spinner';
import { OVERVIEW_MESSAGE_KEYS, useCardDatabaseOverview } from './useCardDatabaseOverview';

import './CardDatabase.css';

export interface CardDatabaseOverviewProps {
  onViewSets?: () => void;
}

const REMOVABLE: ReadonlyArray<CardSource['kind']> = ['custom', 'spoiler', 'legacy'];

const formatDate = (iso?: string) => (iso ? new Date(iso).toLocaleString() : '');

const CardDatabaseOverview = ({ onViewSets }: CardDatabaseOverviewProps) => {
  const { t } = useTranslation();
  const overview = useCardDatabaseOverview();
  const fileInput = useRef<HTMLInputElement>(null);
  const disabled = overview.busy !== null;
  const addCustomRef = useRef<HTMLButtonElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const [removing, setRemoving] = useState<{ source: CardSource; index: number } | null>(null);
  const removedIndex = useRef<number | null>(null);

  // The button that was pressed goes with its row, so focus moves to the one that took its place.
  useEffect(() => {
    if (disabled || removedIndex.current === null) {
      return;
    }
    const index = removedIndex.current;
    removedIndex.current = null;
    if (focusIsLost()) {
      const buttons = Array.from(table.current?.querySelectorAll('button') ?? []);
      (buttons[index] ?? buttons.at(-1) ?? addCustomRef.current)?.focus();
    }
  }, [disabled]);

  const confirmRemoval = () => {
    if (removing) {
      setRemoving(null);
      removedIndex.current = removing.index;
      void overview.removeSource(removing.source.id);
    }
  };

  const onFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length) {
      void overview.addCustomFiles(files);
    }
  };

  const answer = async (choice: NewSetsChoice) => {
    const saved = await overview.answerUnknownSets(choice === 'view' ? 'keep-disabled' : choice);
    if (saved && choice === 'view') {
      onViewSets?.();
    }
  };

  if (overview.loading) {
    return <Spinner size={32} />;
  }

  const { summary } = overview;
  const hasData = Boolean(summary && summary.cards + summary.tokens > 0);

  return (
    <div className="cardDatabase-overview">
      <p>{hasData ? t('CardDatabaseOverview.summary', { ...summary }) : t('CardDatabaseOverview.empty')}</p>

      <NewSetsPrompt
        codes={overview.unknownSets}
        error={overview.newSetsError}
        onAnswer={answer}
        returnFocusTo={addCustomRef}
      />

      {overview.sources.length > 0 && (
        <table ref={table} className="cardDatabase-sourceTable">
          <caption>{t('CardDatabaseOverview.sources')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('CardDatabaseOverview.column.file')}</th>
              <th scope="col">{t('CardDatabaseOverview.column.kind')}</th>
              <th scope="col">{t('CardDatabaseOverview.column.origin')}</th>
              <th scope="col">{t('CardDatabaseOverview.column.contents')}</th>
              <th scope="col">{t('CardDatabaseOverview.column.imported')}</th>
              <th scope="col" aria-label={t('CardDatabaseOverview.button.remove')} />
            </tr>
          </thead>
          <tbody>
            {overview.sources.map((source) => (
              <tr key={source.id}>
                <td>
                  {source.fileName}
                  {source.sourceVersion && (
                    <div className="cardDatabase-muted">{t('CardDatabaseOverview.version', { version: source.sourceVersion })}</div>
                  )}
                </td>
                <td>{t(`CardDatabaseOverview.kind.${source.kind}`)}</td>
                <td title={source.url}>{t(`CardDatabaseOverview.origin.${source.origin}`)}</td>
                <td>{t('CardDatabaseOverview.contents', { ...source.counts })}</td>
                <td>{formatDate(source.importedAt)}</td>
                <td>
                  {REMOVABLE.includes(source.kind) && (
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={disabled}
                      aria-label={`${t('CardDatabaseOverview.button.remove')} ${source.fileName}`}
                      onClick={(e) => {
                        const buttons = Array.from(table.current?.querySelectorAll('button') ?? []);
                        e.currentTarget.focus(); // Safari doesn't focus a clicked button.
                        setRemoving({ source, index: buttons.indexOf(e.currentTarget) });
                      }}
                    >
                      {t('CardDatabaseOverview.button.remove')}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {removing && (
        <LossPrompt
          title={t('CardDatabaseOverview.removeFile.title', { file: removing.source.fileName })}
          message={t('CardDatabaseOverview.removeFile.message')}
          cancelLabel={t('Common.action.cancel')}
          confirmLabel={t('CardDatabaseOverview.removeFile.confirm')}
          onCancel={() => setRemoving(null)}
          onConfirm={confirmRemoval}
        />
      )}

      <div className="cardDatabase-actions">
        <Button disabled={disabled || overview.sources.length === 0} onClick={overview.reload}>
          {t('CardDatabaseOverview.button.reload')}
        </Button>
        <Button ref={addCustomRef} disabled={disabled} onClick={() => fileInput.current?.click()}>
          {t('CardDatabaseOverview.button.addCustom')}
        </Button>
        <input ref={fileInput} type="file" accept=".xml" multiple hidden onChange={onFiles} data-testid="custom-set-input" />
      </div>
      <div className="cardDatabase-actions">
        <Button disabled={disabled} onClick={overview.checkCardDatabase}>{t('CardDatabaseOverview.button.checkCards')}</Button>
        <Button disabled={disabled} onClick={overview.updateTokens}>{t('CardDatabaseOverview.button.updateTokens')}</Button>
        <Button disabled={disabled} onClick={overview.updateSpoilers}>{t('CardDatabaseOverview.button.updateSpoilers')}</Button>
        {overview.busy && <Spinner size={20} />}
      </div>
      {overview.lastUpdateCheck && (
        <div className="cardDatabase-muted">
          {t('CardDatabaseOverview.lastCheck', { date: formatDate(overview.lastUpdateCheck) })}
        </div>
      )}

      {overview.message && (
        <Notice severity={overview.message.severity} role="status">
          {'text' in overview.message
            ? overview.message.text
            : t(OVERVIEW_MESSAGE_KEYS[overview.message.key], overview.message.params)}
        </Notice>
      )}
    </div>
  );
};

export default CardDatabaseOverview;
