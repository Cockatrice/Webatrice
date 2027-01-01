import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Diamond, Droplet, Ellipsis, Flame, Heart, Skull, Sun, TreePine, Zap } from 'lucide-react';
import { useAnimationPreference } from '@app/hooks';

import { isContextMenuKey, type MenuAnchor } from '@app/components';
import { ContextMenuPopup } from '../../context-menus/ContextMenu/ContextMenu';
import { usePendingTargetContext } from '../../ui/PendingTargetContext';
import { makeCardKey, useCardRegistry } from '../../../utils/CardRegistry/CardRegistryContext';
import { usePlayerSeatContext } from '../../ui/PlayerBoard/PlayerSeatContext';
import { useCardPreviewActions } from '../../ui/CardPreviewContext';
import { getScryfallUrlByIdOrExactName } from '@app/services';
import { cx } from '@app/utils';
import { ScryfallImageSize } from '@cockatrice/datatrice';
import { CARD_WIDTH } from '../../ui/SeatCard/cardSize';
import { useValueFlash } from '../../ui/ValueFlash/useValueFlash';
import ValueFlashOverlay from '../../ui/ValueFlash/ValueFlashOverlay';
import ZoneBackground from '../../ui/ZoneBackground/ZoneBackground';
import ZoneStack from '../../ui/ZoneStack/ZoneStack';
import { MANA_COLORS } from './manaColors';
import {
  INFO_FONT_MAX_PX,
  INFO_FONT_MIN_PX,
  INFO_GAP_EM,
  INFO_PADDING_EM,
  LIFE_TILE_EM,
  MANA_GRID_COLUMNS,
  MANA_GRID_GAP_PX,
  MANA_PIP_EM,
} from '../../ui/seatFit';
import { GAME_FOCUS_RING } from '../../ui/focusRing';
import './PlayerInfoPanel.css';

// Local symbols also distinguish the pool when card art is unavailable.
const MANA_ICONS = { W: Sun, U: Droplet, B: Skull, R: Flame, G: TreePine, C: Diamond, O: Zap };

function counterStep(event: KeyboardEvent): 1 | -1 | 0 {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
    return 0;
  }
  return event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : 0;
}

function ManaPip({
  symbol,
  label,
  count,
  tint,
  onIncrement,
  onDecrement,
  tabIndex,
  onFocus,
}: {
  symbol: keyof typeof MANA_ICONS;
  label: string;
  count: number;
  tint: string;
  /** Left-click handler. When present the pip becomes clickable and
   *  fires the Cockatrice canonical ±1 counter change on the server. */
  onIncrement?: () => void;
  /** Right-click handler; suppresses the browser context menu. */
  onDecrement?: () => void;
  tabIndex?: number;
  onFocus?: () => void;
}) {
  const clickable = !!onIncrement || !!onDecrement;
  const Icon = MANA_ICONS[symbol];
  return (
    <div
      className={cx(
        'flex items-center justify-center rounded-sm bg-bg-sunken tabular-nums leading-none',
        count ? 'font-bold text-text-primary' : 'text-text-secondary',
        count >= 10 && 'flex-col',
        clickable && 'cursor-pointer hover:bg-bg-elevated',
        clickable && GAME_FOCUS_RING,
      )}
      style={{ height: `${MANA_PIP_EM}em`, containerType: 'inline-size' }}
      title={label}
      role={clickable ? 'spinbutton' : undefined}
      tabIndex={clickable ? tabIndex : undefined}
      aria-label={clickable ? label : undefined}
      aria-valuenow={clickable ? count : undefined}
      aria-valuemin={clickable ? 0 : undefined}
      onFocus={onFocus}
      onKeyDown={clickable ? (e) => {
        const step = counterStep(e);
        if (step !== 0) {
          e.preventDefault();
          (step > 0 ? onIncrement : onDecrement)?.();
        }
      } : undefined}
      onClick={onIncrement}
      onContextMenu={
        onDecrement
          ? (e) => {
            e.preventDefault();
            onDecrement();
          }
          : undefined
      }
    >
      <Icon
        size={count >= 10 ? '0.9em' : '1.1em'}
        aria-hidden
        strokeWidth={2.5}
        style={{ color: `color-mix(in srgb, ${tint} 42%, rgb(var(--text-primary)))` }}
      />
      {!clickable && <span className="sr-only">{label}</span>}
      <span
        aria-hidden={clickable || undefined}
        style={{
          // At roughly 0.54em per digit, four digits can still use almost the full line height.
          fontSize: count >= 10 ? `min(1em, ${184 / String(count).length}cqw)` : '1.2em',
          letterSpacing: count >= 1000 ? '-0.06em' : undefined,
        }}
      >
        {count}
      </span>
    </div>
  );
}

const INFO_COLUMN_STYLE = {
  fontSize: `clamp(${INFO_FONT_MIN_PX}px, calc(${CARD_WIDTH} * ${INFO_FONT_MAX_PX} / 72), ${INFO_FONT_MAX_PX}px)`,
  // Leave the seat fit budget alone. Tighter vertical padding keeps the
  // last row in view at the minimum card scale on a 720px display.
  padding: `${INFO_GAP_EM}em ${INFO_PADDING_EM}em`,
  gap: `${INFO_GAP_EM}em`,
};
const MANA_GRID_STYLE = { gap: `${MANA_GRID_GAP_PX}px` };
const MANA_PIP_SLOT_STYLE = {
  width: `calc((100% - ${(MANA_GRID_COLUMNS - 1) * MANA_GRID_GAP_PX}px) / ${MANA_GRID_COLUMNS})`,
};
const INFO_STACK_STYLE = { gap: `${INFO_GAP_EM}em` };

const NO_MODIFIERS = (event: KeyboardEvent) => !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;

function PlayerMenuButton() {
  const { t } = useTranslation();
  const { isSelf, name, battlefieldMenuItems, opponentBattlefieldMenuItems } = usePlayerSeatContext();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const openBelow = (button: HTMLElement) => setAnchor({
    rect: button.getBoundingClientRect(),
    placement: 'below',
    align: 'end',
  });
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={t('PlayerInfoPanel.playerMenu', { name })}
        aria-haspopup="menu"
        aria-expanded={anchor != null}
        onClick={(e) => (anchor ? setAnchor(null) : openBelow(e.currentTarget))}
        onKeyDown={(e) => {
          if (isContextMenuKey(e)) {
            e.preventDefault();
            openBelow(e.currentTarget);
          }
        }}
        className={[
          'absolute top-0 right-0 z-20 grid size-6 place-items-center rounded-sm text-text-secondary hover:bg-bg-elevated',
          GAME_FOCUS_RING,
        ].join(' ')}
      >
        <Ellipsis size={18} strokeWidth={3} aria-hidden />
      </button>
      {anchor && (
        <ContextMenuPopup
          items={isSelf ? battlefieldMenuItems : opponentBattlefieldMenuItems}
          anchor={anchor}
          label={t('PlayerBoard.playerMenu', { name })}
          onClose={() => setAnchor(null)}
          triggerRef={buttonRef}
        />
      )}
    </>
  );
}

// Prefer two balanced lines to a lone final letter. A soft break keeps the
// name on one line when it fits and leaves existing word boundaries alone.
function breakableName(name: string) {
  if (!/^[\p{L}\p{N}]{8,14}$/u.test(name)) {
    return name;
  }
  const letters = Array.from(name);
  const middle = Math.ceil(letters.length / 2);
  return <>{letters.slice(0, middle).join('')}<wbr />{letters.slice(middle).join('')}</>;
}

export default function PlayerInfoPanel() {
  const {
    counterCommands,
    deck,
    isSelf,
    isActive,
    life,
    lifeControl,
    manaCounters,
    name,
    openLifePrompt,
    playerId,
    seat,
    seatGrid,
    setLife,
  } = usePlayerSeatContext();
  const { t } = useTranslation();
  const { setHoveredCard } = useCardPreviewActions();
  const commander = deck.find((c) => c.commander);
  const portrait = seat.avatarUrl
    ?? (commander ? getScryfallUrlByIdOrExactName(commander, ScryfallImageSize.ArtCrop) : null);
  const { pending, pickArrowAt } = usePendingTargetContext();
  const arrowPicking = pending?.kind === 'arrow';
  const registry = useCardRegistry();
  const blockRef = useRef<HTMLDivElement | null>(null);
  const lifeRef = useRef<HTMLDivElement | null>(null);
  const lifeFocused = useRef(false);
  const pickSource = useRef(pending?.source);
  if (pending) {
    pickSource.current = pending.source;
  }
  const wasPicking = useRef(arrowPicking);
  useLayoutEffect(() => {
    const ended = wasPicking.current && !arrowPicking;
    wasPicking.current = arrowPicking;
    const active = document.activeElement;
    if (!ended || isSelf || !lifeFocused.current || (active !== lifeRef.current && active !== document.body && active != null)) {
      return;
    }
    lifeFocused.current = false;
    const source = pickSource.current;
    const card = source && registry?.get(makeCardKey(source.playerId, source.zone, source.cardId));
    const target = card?.isConnected ? card : blockRef.current?.querySelector<HTMLElement>('button[aria-haspopup="menu"]');
    target?.focus();
  }, [arrowPicking, isSelf, registry]);
  const [manaFocus, setManaFocus] = useState(0);
  const lifeFlash = useValueFlash(lifeControl?.value, useAnimationPreference('lifeCounterAnimations'));
  // Mana pool: read from the wired `manaCounters` when available
  // (Redux-authoritative), fall back to zeros during pre-hydration.
  // Local mana pool is per-player and matches Cockatrice's
  // Servatrice-created counters (w/u/b/r/g/x/storm) — see
  // server_player.cpp:96-102.
  const manaPool: Record<'W' | 'U' | 'B' | 'R' | 'G' | 'C' | 'O', number> = {
    W: manaCounters?.W?.count ?? 0,
    U: manaCounters?.U?.count ?? 0,
    B: manaCounters?.B?.count ?? 0,
    R: manaCounters?.R?.count ?? 0,
    G: manaCounters?.G?.count ?? 0,
    C: manaCounters?.C?.count ?? 0,
    O: manaCounters?.O?.count ?? 0,
  };

  return (
    <div
      className="relative isolate flex min-h-0 flex-col overflow-y-auto border-r border-border-subtle bg-bg-surface/70"
      style={{ ...seatGrid.info, ...INFO_COLUMN_STYLE }}
    >
      <ZoneBackground zone="playerInfo" />
      <div className="player-identity relative" ref={blockRef} style={{ minHeight: `${LIFE_TILE_EM}em` }}>
        <div
          ref={lifeRef}
          onFocus={() => {
            lifeFocused.current = true;
          }}
          onBlur={(e) => {
            if (e.relatedTarget != null) {
              lifeFocused.current = false;
            }
          }}
          role={isSelf ? 'spinbutton' : arrowPicking ? 'button' : 'group'}
          tabIndex={isSelf || arrowPicking ? 0 : undefined}
          aria-label={t('PlayerInfoPanel.life', { name })}
          aria-valuenow={isSelf ? life : undefined}
          title={isSelf ? t('PlayerInfoPanel.lifeHint') : undefined}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && NO_MODIFIERS(e) && pickArrowAt(e.currentTarget)) {
              e.preventDefault();
              return;
            }
            if (!isSelf) {
              return;
            }
            const step = counterStep(e);
            if (step !== 0) {
              e.preventDefault();
              setLife((l) => l + step);
            } else if (e.key === 'Enter' && NO_MODIFIERS(e)) {
              e.preventDefault();
              openLifePrompt();
            }
          }}
          // Arrow target for right-click-drag arrows aimed at a player's
          // life total. The interactions hook hit-tests by looking for
          // `[data-arrow-target-kind="player"]` under the pointer; the
          // overlay resolves player-targeted committed arrows the same
          // way. Both self and opponent pills carry these — you can
          // point arrows at yourself in Cockatrice too.
          data-arrow-target-kind="player"
          data-arrow-target-player-id={playerId}
          onClick={isSelf ? () => setLife((l) => l + 1) : undefined}
          onContextMenu={
            isSelf
              ? (e) => {
                e.preventDefault();
                setLife((l) => l - 1);
              }
              : undefined
          }
          className={cx(
            'relative flex h-full flex-col rounded-md overflow-hidden text-text-primary',
            isActive ? 'bg-accent-soft' : 'bg-bg-surface',
            (isSelf || arrowPicking) && GAME_FOCUS_RING,
            isSelf && 'cursor-pointer select-none',
          )}
          onMouseEnter={commander && !seat.avatarUrl ? () => setHoveredCard(commander) : undefined}
        >
          <div className={cx('flex min-h-6 shrink-0 items-center gap-1 pl-1 pr-6', isActive && 'text-accent')}>
            {isActive && (
              <span aria-hidden className="shrink-0 border-y-[0.6em] border-y-transparent border-l-[0.8em] border-l-current" />
            )}
            <span className={cx('player-name font-bold', name.length > 7 ? 'text-[min(1.2em,13cqw)]' : 'text-[1.5em]')} title={name}>
              {breakableName(name)}
            </span>
          </div>
          <div className="player-life flex min-h-0 flex-1 items-center justify-center gap-1 pointer-events-none">
            <span className="player-portrait relative grid shrink-0 place-items-center">
              {portrait && (
                <img
                  key={portrait}
                  src={portrait}
                  alt=""
                  draggable={false}
                  className="absolute inset-0 size-full rounded-full object-cover"
                  onError={(event) => {
                    event.currentTarget.hidden = true;
                  }}
                />
              )}
              <Heart
                className={cx(
                  'text-danger',
                  portrait ? 'absolute -bottom-px -right-px size-1/2 rounded-full bg-bg-surface fill-current p-px' : 'size-full p-0.5',
                )}
                aria-hidden
              />
            </span>
            <span
              className="font-modern font-bold tabular-nums leading-none"
              style={{ fontSize: `min(3.8em, 100cqh, ${100 / String(life).length}cqw)` }}
            >
              {life}
            </span>
          </div>
          {commander && (
            <span
              className="player-commander shrink-0 text-center text-text-secondary"
              title={t('PlayerInfoPanel.commander', { name: commander.name })}
            >
              <span className="sr-only">{t('PlayerInfoPanel.commander', { name: commander.name })}</span>
              <span aria-hidden>{commander.name}</span>
            </span>
          )}
          <ValueFlashOverlay flash={lifeFlash} kind="change" />
        </div>
        <PlayerMenuButton />
      </div>

      <div className="flex min-w-0 grow shrink-0 flex-col" style={INFO_STACK_STYLE}>
        <div
          role="group"
          aria-label={t('PlayerInfoPanel.manaPool')}
          className="flex shrink-0 flex-wrap justify-center"
          style={MANA_GRID_STYLE}
          onKeyDown={(e) => {
            if (!isSelf || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) {
              return;
            }
            e.preventDefault();
            const next = (manaFocus + (e.key === 'ArrowRight' ? 1 : -1) + MANA_COLORS.length) % MANA_COLORS.length;
            setManaFocus(next);
            e.currentTarget.querySelectorAll<HTMLElement>('[role="spinbutton"]')[next]?.focus();
          }}
        >
          {MANA_COLORS.map((m, i) => {
            const counter = manaCounters?.[m.symbol];
            const canModify = isSelf && counter != null;
            const pip = (
              <ManaPip
                symbol={m.symbol}
                label={t(`PlayerInfoPanel.mana.${m.symbol}`)}
                tabIndex={i === manaFocus ? 0 : -1}
                onFocus={() => setManaFocus(i)}
                tint={m.tint}
                count={manaPool[m.symbol]}
                onIncrement={
                  canModify
                    ? () => counterCommands.increment(counter.id, 1)
                    : undefined
                }
                onDecrement={
                  canModify
                    ? () => counterCommands.increment(counter.id, -1)
                    : undefined
                }
              />
            );
            return <div key={m.symbol} style={MANA_PIP_SLOT_STYLE}>{pip}</div>;
          })}
        </div>
        <ZoneStack />
      </div>
    </div>
  );
}
