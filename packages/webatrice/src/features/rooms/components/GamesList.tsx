import { useCallback, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Gavel, Info, Link } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Game, Room } from '@cockatrice/datatrice';
import { Menu, MenuItem, MenuSeparator, VirtualRows } from '@app/components';
import { AlertDialog, ConfirmDialog } from '@app/dialogs';
import { cx } from '@app/utils';

import RoomGameInfoDialog from '../dialogs/RoomGameInfoDialog/RoomGameInfoDialog';
import GameRow, { ActionsSizer, gameName } from './GameRow';
import PasswordPopover from './PasswordPopover';
import QuickFilterBar, { SORT_KEYS } from './QuickFilterBar';
import { useElementWidth } from './useElementWidth';
import { useGameLink } from './useGameLink';
import { useNowSeconds } from './useNowSeconds';
import { useRoomGameFilters } from './useRoomGameFilters';
import { useRoomGames } from './useRoomGames';

interface GamesListProps {
  room: Room;
  header?: ReactNode;
}

const ROW_HEIGHT_FALLBACK = 40;
const WATCHING_MIN_WIDTH = 760;
// Below this the details of a game rarely fit beside its seats, so they go underneath.
const DETAILS_BESIDE_MIN_WIDTH = 840;
// Below this the seat dots go and the buttons tighten, to leave room for the game's name.
const COMPACT_MAX_WIDTH = 600;
const PASSWORD_TOGGLE_MIN_WIDTH = 980;
const SEATS_WIDTH = 116;
const WATCHING_WIDTH = 92;
const ACTIONS_MIN_WIDTH = 216;
const SIZER = 'invisible absolute right-0 top-0 w-max';

function rowHeight(): number {
  const raw = typeof window === 'undefined'
    ? ''
    : getComputedStyle(document.documentElement).getPropertyValue('--row-h');
  const parsed = Number.parseFloat(raw);
  return Math.round((Number.isFinite(parsed) && parsed > 0 ? parsed : ROW_HEIGHT_FALLBACK) * 1.5);
}

export default function GamesList({ room, header }: GamesListProps) {
  const { t } = useTranslation();
  const games = useRoomGames(room);
  const {
    gameList, selectedGameId, sort, sortDescending: descending, onSort, listRef, getRowProps, onRowsRendered,
    handleSelect, handleActivate, onAction, onMore, moreMenu, password,
  } = games;
  const roomFilters = useRoomGameFilters(room.info.roomId);
  const nowSeconds = useNowSeconds();
  const gameLink = useGameLink();
  const [measureRef, width, section] = useElementWidth<HTMLElement>();
  const [gridHeader, setGridHeader] = useState<HTMLElement | null>(null);
  const [grid, setGrid] = useState<HTMLElement | null>(null);
  const watchingColumn = width >= WATCHING_MIN_WIDTH;
  const stacked = width < DETAILS_BESIDE_MIN_WIDTH;
  const passwordInBar = width >= PASSWORD_TOGGLE_MIN_WIDTH;
  const compact = width < COMPACT_MAX_WIDTH;
  const [seatsSizer, seatsNeed] = useElementWidth<HTMLElement>();
  const [actionsSizer, actionsNeed] = useElementWidth<HTMLElement>();
  const seatsWidth = compact && Number.isFinite(seatsNeed) ? seatsNeed + 1 : SEATS_WIDTH;
  const actionsFit = Number.isFinite(actionsNeed) ? actionsNeed + 1 : ACTIONS_MIN_WIDTH;
  const actionsWidth = compact ? actionsFit : Math.max(ACTIONS_MIN_WIDTH, actionsFit);
  const columns = [
    'minmax(0,1fr)', `${seatsWidth}px`, ...(watchingColumn ? [`${WATCHING_WIDTH}px`] : []), `${actionsWidth}px`,
  ].join(' ');
  const joinLock = gameList.some(({ info }) => info.withPassword);
  const spectateLock = gameList.some(({ info }) => info.withPassword && info.spectatorsNeedPassword);
  const [height] = useState(rowHeight);

  const passwordGameId = password?.gameId;
  const passwordAction = password?.action;
  const passwordAnchor = useCallback(
    () => (passwordGameId == null
      ? null
      : section?.querySelector<HTMLElement>(`[data-${passwordAction}-game="${passwordGameId}"]`) ?? null),
    [section, passwordGameId, passwordAction],
  );

  const renderGameRow = useCallback((game: Game, index: number, style: CSSProperties) => (
    <GameRow
      key={game.info.gameId}
      roomId={room.info.roomId}
      gameId={game.info.gameId}
      index={index}
      style={style}
      columns={columns}
      selected={game.info.gameId === selectedGameId}
      getRowProps={getRowProps}
      nowSeconds={nowSeconds}
      gametypeMap={room.gametypeMap}
      watchingColumn={watchingColumn}
      stacked={stacked}
      compact={compact}
      onSelect={handleSelect}
      onActivate={handleActivate}
      onAction={onAction}
      onMore={onMore}
    />
  ), [
    columns, selectedGameId, getRowProps, nowSeconds, room.info.roomId, room.gametypeMap, watchingColumn,
    stacked, compact, handleSelect, handleActivate, onAction, onMore,
  ]);

  const gameHeading = t('GamesList.column.game', { sort: t(SORT_KEYS[sort ?? 'custom']) });

  return (
    <section
      ref={measureRef}
      aria-label={t('GamesList.heading', { room: room.info.name })}
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-ui-lg border border-border-subtle bg-bg-surface shadow-panel"
    >
      {header}
      <div className={cx('flex flex-col overflow-y-auto px-pad pb-3', header ? '-mt-1 pt-1' : 'pt-3')}>
        <QuickFilterBar
          roomFilters={roomFilters}
          gametypeMap={room.gametypeMap}
          passwordInBar={passwordInBar}
          sort={sort}
          onSort={onSort}
        />
      </div>

      <div
        ref={setGrid}
        role="grid"
        tabIndex={-1}
        aria-label={t('GamesList.heading', { room: room.info.name })}
        aria-rowcount={gameList.length + 1}
        // Clip rather than hide: a flex item that can't scroll never gets smaller than its content, here the headings
        // and one row. Firefox ignores min-height: min-content, so it can't hold that space for a scrolling box.
        className="flex flex-1 flex-col overflow-clip border-t border-border-subtle"
      >
        <div role="rowgroup" className="shrink-0">
          <div
            ref={setGridHeader}
            role="row"
            aria-rowindex={1}
            className={[
              'relative grid items-center overflow-hidden border-b border-border-subtle bg-bg-elevated/40 px-pad py-1.5',
              'text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted [scrollbar-gutter:stable]',
              compact ? 'gap-2' : 'gap-gap',
            ].join(' ')}
            style={{ gridTemplateColumns: columns }}
          >
            <span
              role="columnheader"
              aria-sort={sort ? (descending ? 'descending' : 'ascending') : undefined}
              className="flex min-w-0 items-center gap-1"
            >
              <span className="truncate" title={gameHeading}>{gameHeading}</span>
              {sort && (descending
                ? <ArrowDown size={11} className="shrink-0" aria-hidden />
                : <ArrowUp size={11} className="shrink-0" aria-hidden />)}
            </span>
            <span role="columnheader">{t('GamesList.column.seats')}</span>
            {watchingColumn && <span role="columnheader">{t('GamesList.column.watching')}</span>}
            <span role="columnheader" className={cx('text-right', compact ? 'pr-6' : 'pr-9')}>{t('GamesList.column.actions')}</span>
            <span ref={seatsSizer} aria-hidden className={cx(SIZER, 'flex flex-col')}>
              <span>{t('GamesList.column.seats')}</span>
              <span className="text-[12px] font-normal normal-case tabular-nums tracking-normal">88 / 88</span>
            </span>
            <span ref={actionsSizer} aria-hidden className={cx(SIZER, 'normal-case tracking-normal')}>
              <ActionsSizer compact={compact} joinLock={joinLock} spectateLock={spectateLock} />
            </span>
          </div>
        </div>
        {gameList.length === 0 ? (
          <div className="flex min-h-0 flex-1 flex-col items-center gap-2 px-4 py-8 text-center text-sm text-text-muted">
            {roomFilters.isActive && roomFilters.counts.total > 0 ? (
              <>
                <span>{t('GamesList.emptyFiltered')}</span>
                <button
                  type="button"
                  onClick={roomFilters.clear}
                  className={[
                    'rounded-ui-sm px-1 font-medium text-accent hover:underline',
                    'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-accent',
                  ].join(' ')}
                >
                  {t('QuickFilterBar.clearAll')}
                </button>
              </>
            ) : (
              <span>{t('GamesList.empty')}</span>
            )}
          </div>
        ) : (
          // Reserve one row under the column headings before filters take the remaining height.
          // Size containment keeps the virtual list's full scroll height out of the grid minimum.
          <div className="flex-1 [contain:size]" style={{ minHeight: height }}>
            <VirtualRows
              items={gameList}
              rowHeight={height}
              role="rowgroup"
              className="[scrollbar-gutter:stable]"
              renderRow={renderGameRow}
              listRef={listRef}
              onRowsRendered={onRowsRendered}
            />
          </div>
        )}
      </div>

      {moreMenu && (
        <Menu
          anchor={moreMenu.anchor}
          label={t('GameRow.more', { game: gameName(t, moreMenu.game) })}
          triggerRef={{ current: moreMenu.button }}
          onClose={games.closeMore}
        >
          <MenuItem icon={<Info size={14} />} onSelect={() => games.openInfo(moreMenu.game.info.gameId)}>
            {t('GamesList.action.info')}
          </MenuItem>
          <MenuItem
            icon={<Link size={14} />}
            disabled={!gameLink.available}
            disabledReason={gameLink.unavailableReason ?? undefined}
            onSelect={() => gameLink.copy(moreMenu.game.info)}
          >
            {t('GamesList.action.copyLink')}
          </MenuItem>
          {games.isJudgeUser && (
            <>
              <MenuSeparator />
              <MenuItem
                icon={<Gavel size={14} />}
                disabled={!moreMenu.state.canJoin}
                onSelect={() => games.judge(moreMenu.game.info.gameId, 'join')}
              >
                {t('GamesList.action.judge')}
              </MenuItem>
              <MenuItem
                icon={<Gavel size={14} />}
                disabled={!moreMenu.state.canSpectate}
                onSelect={() => games.judge(moreMenu.game.info.gameId, 'spectate')}
              >
                {t('GamesList.action.judgeSpectate')}
              </MenuItem>
            </>
          )}
        </Menu>
      )}

      <RoomGameInfoDialog
        game={games.infoGame}
        gametypeMap={room.gametypeMap}
        nowSeconds={nowSeconds}
        onClose={games.closeInfo}
      />
      <ConfirmDialog
        cancelDefault
        title={t('GameLink.confirm.title')}
        message={t('GameLink.full')}
        confirmLabel={t('GameLink.yes')}
        cancelLabel={t('GameLink.no')}
        isOpen={games.spectatorConfirmationRequired}
        onConfirm={games.confirmSpectatorJoin}
        onCancel={games.cancelSpectatorJoin}
      />
      {password && (
        <PasswordPopover
          key={password.gameId}
          anchor={passwordAnchor}
          fallback={gridHeader}
          focusFallback={grid}
          layoutKey={gameList}
          gameName={password.description || t('GameRow.untitled', { id: password.gameId })}
          spectating={password.action === 'spectate'}
          onSubmit={games.submitPassword}
          onCancel={games.cancelPassword}
        />
      )}
      <AlertDialog
        isOpen={games.joinError !== null}
        title={t('GamesList.error.title')}
        message={games.joinErrorMessage}
        onDismiss={games.clearJoinError}
      />
    </section>
  );
}
