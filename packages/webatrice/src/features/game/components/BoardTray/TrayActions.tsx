import { useTranslation } from 'react-i18next';
import { ArrowDownToLine, Dices, Layers, Plus, RotateCcw, Shuffle, type LucideIcon } from 'lucide-react';

import { cx } from '@app/utils';

import { usePlayerSeatContext } from '../ui/PlayerBoard/PlayerSeatContext';
import { useGameDialogActions } from '../ui/GameDialogActionsContext';
import { useGameReadOnly } from '../ui/GameReadOnlyContext';
import { useGameAffordances } from '../../hooks/useGameAffordances';
import { useGameId } from '../ui/GameIdContext';
import { GAME_FOCUS_RING } from '../ui/focusRing';
import { buildTrayActions, type TrayActionId } from './trayActionList';

const ICON: Record<TrayActionId, LucideIcon> = {
  untapAll: RotateCcw,
  draw: ArrowDownToLine,
  shuffle: Shuffle,
  drawN: Layers,
  rollDie: Dices,
  createToken: Plus,
};

export default function TrayActions() {
  const { t } = useTranslation();
  const gameId = useGameId();
  const readOnly = useGameReadOnly();
  const { canRoll } = useGameAffordances(gameId ?? undefined);
  const { onRequestRollDie } = useGameDialogActions();
  const {
    cardCommands,
    deckCount,
    draw,
    menuShortcut,
    openCreateTokenDialog,
    openDrawCardsPrompt,
    zoneCommands,
  } = usePlayerSeatContext();

  const run: Record<TrayActionId, () => void> = {
    untapAll: () => cardCommands.untapAll(),
    draw: () => draw(1),
    shuffle: () => zoneCommands.shuffleLibrary(),
    drawN: () => openDrawCardsPrompt({ deckSize: deckCount }),
    rollDie: onRequestRollDie,
    createToken: openCreateTokenDialog,
  };
  const actions = buildTrayActions({ canAct: !readOnly, canRoll, deckCount });

  return (
    <div
      className="tray-actions grid w-[clamp(176px,16vw,236px)] shrink-0 grid-cols-2 grid-rows-3 gap-1"
      role="group"
      aria-label={t('BoardTray.actions')}
    >
      {actions.map(({ id, shortcut, disabled }) => {
        const Icon = ICON[id];
        const keys = menuShortcut(shortcut);
        const label = t(`BoardTray.action.${id}`);
        return (
          <button
            key={id}
            type="button"
            data-tray-action
            title={keys.shortcut ? `${label} (${keys.shortcut})` : label}
            disabled={disabled}
            onClick={run[id]}
            aria-keyshortcuts={keys.keyShortcuts || undefined}
            className={cx(
              'tray-action grid min-h-0 min-w-0 content-center rounded-ui-sm border border-border-subtle bg-bg-elevated/60 text-left',
              'text-[12px] font-medium text-text-primary hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-45',
              'board-motion transition-colors',
              GAME_FOCUS_RING,
            )}
          >
            <Icon size={14} className="text-text-secondary" aria-hidden />
            <span className="line-clamp-2 [overflow-wrap:anywhere]">{label}</span>{' '}
            {keys.shortcut && (
              <span className={cx(
                'truncate font-normal leading-none text-text-muted',
                keys.shortcut.length > 12 ? 'text-[9.5px] tracking-[-0.04em]' : 'text-[10.5px]',
              )}>
                {keys.shortcut}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
