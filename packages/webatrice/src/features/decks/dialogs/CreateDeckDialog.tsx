import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, X } from 'lucide-react';

import { FormatPicker } from '../components/FormatPicker';
import type { DeckUploadDestination } from '../hooks/useDeckList';
import { DeckUploadNotice, uploadBlocked } from './DeckUploadNotice';
import { DeckDialogFrame } from './DeckDialogFrame';

export interface CreateDeckDialogProps {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, format: string) => void;
  destination?: DeckUploadDestination;
}

export function CreateDeckDialog({ open, onClose, onCreate, destination }: CreateDeckDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [format, setFormat] = useState('commander');

  useEffect(() => {
    if (!open) {
      return;
    }
    setName('');
    setFormat('commander');
  }, [open]);

  const titleId = useId();

  if (!open) {
    return null;
  }

  const trimmedFormat = format.trim();
  const submitDisabled = !trimmedFormat || uploadBlocked(destination);

  const handleSubmit = () => {
    if (submitDisabled) {
      return;
    }
    onCreate(name.trim(), trimmedFormat.toLowerCase());
  };

  return (
    <DeckDialogFrame onClose={onClose} titleId={titleId}>
      <div
        className={[
          'relative max-h-[calc(100vh-2rem)] w-full max-w-md rounded-xl bg-bg-surface border',
          'border-border-subtle shadow-glow overflow-hidden flex flex-col',
        ].join(' ')}
      >
        <div className="px-5 py-4 border-b border-border-subtle flex items-center justify-between">
          <h2 id={titleId} className="font-modern text-lg font-semibold text-text-primary">{t('CreateDeckDialog.title')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-sm text-text-muted hover:text-text-primary hover:bg-bg-elevated transition-colors"
            aria-label={t('Common.action.close')}
          >
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 space-y-4 overflow-y-auto px-5 py-4">
          <label className="block">
            <span className="text-xs font-medium text-text-secondary uppercase tracking-wider">
              {t('CreateDeckDialog.deckName')}
            </span>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                destination?.confirm(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleSubmit();
                }
              }}
              maxLength={80}
              placeholder={t('CreateDeckDialog.namePlaceholder')}
              autoFocus
              className={[
                'mt-1 w-full bg-bg-base border border-border-subtle rounded-md px-3 py-2',
                'text-sm text-text-primary placeholder:text-text-muted',
                'focus:outline-hidden focus:border-accent focus:ring-1 focus:ring-accent transition-colors',
              ].join(' ')}
            />
          </label>
          <div>
            <span className="text-xs font-medium text-text-secondary uppercase tracking-wider block mb-1">
              {t('CreateDeckDialog.format')}
            </span>
            <FormatPicker
              value={format}
              onChange={(next) => {
                setFormat(next);
                destination?.confirm(false);
              }}
              variant="dialog"
            />
          </div>
          <DeckUploadNotice destination={destination} />
        </div>
        <div className="px-5 py-3 border-t border-border-subtle flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className={[
              'px-3 py-1.5 rounded-md text-sm font-medium text-text-secondary',
              'hover:text-text-primary hover:bg-bg-elevated transition-colors',
            ].join(' ')}
          >
            {t('Common.action.cancel')}
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitDisabled}
            className={[
              'inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md text-sm font-semibold bg-accent text-on-accent',
              'hover:bg-accent-hover shadow-glow disabled:opacity-40 disabled:cursor-not-allowed transition-colors',
            ].join(' ')}
          >
            <Plus size={13} /> {t('Common.action.create')}
          </button>
        </div>
      </div>
    </DeckDialogFrame>
  );
}
