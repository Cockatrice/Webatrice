import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Phase } from '@cockatrice/datatrice';
import { Button } from '@app/components';
import { useMenuShortcut } from '@app/feature-widgets/shortcuts';
import { cx, phaseLabel } from '@app/utils';

import { useHorizontalWheelScroll } from '../../hooks/useHorizontalWheelScroll';
import { formatElapsed } from '../ChatLog/useGameLog';
import PhaseTrack from '../PhaseTrack/PhaseTrack';
import { useCardPreviewActions } from '../ui/CardPreviewContext';
import { useGameId } from '../ui/GameIdContext';
import { useGameReadOnly } from '../ui/GameReadOnlyContext';
import { GAME_FOCUS_RING } from '../ui/focusRing';
import { useTurnBar } from './useTurnBar';

export default function TurnBar() {
  const { t } = useTranslation();
  const gameId = useGameId();
  const readOnly = useGameReadOnly();
  const { activePlayerName, isLocalTurn, activePhase, elapsedSeconds, stack, canPassTurn, handlePass } = useTurnBar(gameId);
  const { setHoveredCard, endHover, showCardInfo } = useCardPreviewActions();
  const passKeys = useMenuShortcut()('game.endTurn');
  const stackRef = useRef<HTMLDivElement>(null);
  useHorizontalWheelScroll(stackRef);

  const turn = activePlayerName ? t('TurnBar.whoseTurn', { name: activePlayerName }) : t('TurnBar.noTurn');
  // The Untap and Draw titles also explain the click action.
  const shortName = activePhase == null ? '' : phaseLabel(t, activePhase, 'short');
  const phaseName = activePhase == null || activePhase === Phase.Untap || activePhase === Phase.Draw
    ? shortName : phaseLabel(t, activePhase, 'title');

  return (
    <div
      data-testid="turn-bar"
      className={cx(
        'game__turnbar flex h-11 min-w-0 shrink-0 items-center gap-1 whitespace-nowrap border-b border-border-subtle',
        'bg-bg-surface px-1.5',
      )}
    >
      <div className="turn-info">
        <div className="turn-owner min-w-0 leading-tight">
          <div className="truncate font-bold text-accent" data-testid="turn-bar-active" title={turn}>
            {turn}
          </div>
          {gameId != null && !readOnly && (
            <div className="turn-clock text-[11px] tabular-nums text-text-secondary" title={t('TurnBar.elapsedTitle')}>
              {formatElapsed(elapsedSeconds)}
            </div>
          )}
        </div>
        <div className="turn-phase font-bold" title={phaseName}>
          <span className="turn-phase-full line-clamp-2">{phaseName}</span>
          <span className="turn-phase-short">{shortName}</span>
        </div>
      </div>
      <PhaseTrack />
      <div
        ref={stackRef}
        className="turn-stack ml-auto flex items-center gap-1.5 overflow-x-auto leading-tight"
        role="group"
        aria-label={t('TurnBar.stack')}
      >
        <span className="shrink-0 text-[12px] text-text-secondary">
          {t('TurnBar.stack')}
        </span>
        {stack.length === 0 && (
          <span className="text-[12px] text-text-primary">{t('TurnBar.stackEmpty')}</span>
        )}
        {stack.map((item) => (
          <button
            key={item.key}
            type="button"
            onMouseEnter={() => setHoveredCard(item.card)}
            onMouseLeave={() => setHoveredCard(null)}
            onFocus={({ currentTarget }) => {
              // A partially exposed first spell can otherwise snap back to the stack heading.
              if (currentTarget.matches(':focus-visible')) {
                currentTarget.scrollIntoView({ block: 'nearest', inline: 'start' });
              }
              setHoveredCard(item.card);
            }}
            onBlur={endHover}
            onClick={() => showCardInfo(item.card)}
            title={t('TurnBar.stackItem', {
              card: item.card.name,
              name: item.playerName ?? t('GameLog.player.number', { id: item.playerId }),
            })}
            className={cx(
              'flex h-7 max-w-[240px] items-center gap-1.5 rounded-ui-sm border border-accent/50 bg-bg-elevated pl-1.5 pr-1.5',
              'text-[12px] font-medium text-text-primary hover:border-accent board-motion transition-colors',
              GAME_FOCUS_RING,
            )}
          >
            <span className="max-w-[35%] shrink-0 truncate text-[10.5px] text-text-muted">{item.playerName}</span>
            <span className="truncate">{item.card.name}</span>
          </button>
        ))}
      </div>
      {!readOnly && (
        <Button
          size="sm"
          variant="secondary"
          onClick={handlePass}
          disabled={!canPassTurn}
          title={canPassTurn ? t('PhaseTrack.passTitle') : t('TurnBar.passDisabled')}
          aria-keyshortcuts={passKeys.keyShortcuts || undefined}
          className={cx('turn-pass shrink-0 board-motion', canPassTurn && isLocalTurn && 'turn-pass--local')}
        >
          {t('TurnBar.pass')}
          {passKeys.shortcut && <span className="turn-pass-keys truncate text-[11px]">{passKeys.shortcut}</span>}
        </Button>
      )}
    </div>
  );
}
