import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FolderInput } from 'lucide-react';

import type { DeckMoveTarget } from '../deckFolders';
import type { FlatDeck } from '../deckTree';
import { DeckDialogFrame } from './DeckDialogFrame';

export interface MoveDeckDialogProps {
  deck: FlatDeck;
  folderPaths: readonly string[];
  moveTarget: (path: string) => DeckMoveTarget;
  busy?: boolean;
  onCancel: () => void;
  onMove: (targetPath: string) => void;
}

export function MoveDeckDialog({ deck, folderPaths, moveTarget, busy, onCancel, onMove }: MoveDeckDialogProps) {
  const { t } = useTranslation();
  const others = folderPaths.filter((path) => path !== deck.path).map((path) => ({ path, status: moveTarget(path) }));
  const targets = others.filter(({ status }) => status === 'private' || (status === 'public' && deck.visibility !== 'private'));
  const [choice, setChoice] = useState<(typeof targets)[number] | undefined>(targets[0]);
  const selected = targets.find(({ path, status }) => path === choice?.path && status === choice?.status);
  const titleId = useId();
  const close = () => {
    if (!busy) {
      onCancel();
    }
  };

  return (
    <DeckDialogFrame onClose={close} titleId={titleId}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (selected && !busy) {
            onMove(selected.path);
          }
        }}
        className="relative w-full max-w-sm rounded-xl bg-bg-surface border border-border-subtle shadow-glow overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-border-subtle">
          <h2 id={titleId} className="font-modern text-lg font-semibold text-text-primary">{t('MoveDeck.title', { name: deck.name })}</h2>
        </div>
        <div className="px-5 py-4 space-y-2">
          <label className="block">
            <span className="text-xs font-medium text-text-secondary uppercase tracking-wider">{t('MoveDeck.target')}</span>
            <select
              value={selected?.path ?? '/'}
              disabled={busy || targets.length === 0}
              onChange={(e) => setChoice(targets.find(({ path }) => path === e.target.value))}
              className="mt-1 w-full bg-bg-base border border-border-subtle rounded-md px-3 py-2 text-sm text-text-primary"
            >
              {!selected && (
                <option disabled value="/">{t(targets.length ? 'MoveDeck.chooseFolder' : 'MoveDeck.noFolder')}</option>
              )}
              {targets.map(({ path }) => (
                <option key={path} value={path}>{path || t('DeckFolders.root')}</option>
              ))}
            </select>
          </label>
          {deck.visibility === 'private' && others.some(({ status }) => status === 'public') && (
            <p className="text-xs text-text-secondary">{t('MoveDeck.privateOnly')}</p>
          )}
          {others.some(({ status }) => status === 'ambiguous') && (
            <p className="text-xs text-text-secondary">{t('MoveDeck.ambiguous')}</p>
          )}
          {deck.visibility === 'inherited' && selected?.status === 'private' && (
            <p className="text-xs text-text-secondary">{t('MoveDeck.becomesPrivate')}</p>
          )}
          {deck.visibility === 'inherited' && selected?.status === 'public' && (
            <p className="text-xs text-text-secondary">{t('MoveDeck.staysPublic')}</p>
          )}
          <p className="text-xs text-text-muted">{t('MoveDeck.howItWorks')}</p>
          {busy && <p role="status" className="text-xs text-text-secondary">{t('MoveDeck.moving')}</p>}
        </div>
        <div className="px-5 py-3 border-t border-border-subtle flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={close}
            disabled={busy}
            className="px-3 py-1.5 rounded-md text-sm font-medium text-text-secondary hover:text-text-primary hover:bg-bg-elevated"
          >
            {t('MoveDeck.cancel')}
          </button>
          <button
            type="submit"
            disabled={busy || !selected}
            className={[
              'inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md text-sm font-semibold bg-accent text-on-accent',
              'hover:bg-accent-hover disabled:opacity-40',
            ].join(' ')}
          >
            <FolderInput size={13} /> {t('MoveDeck.move')}
          </button>
        </div>
      </form>
    </DeckDialogFrame>
  );
}
