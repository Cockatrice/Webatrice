import { useCallback, useId, useRef, useState, type KeyboardEvent, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { useListRef } from 'react-window';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronsDown, ChevronsUp, ChevronUp } from 'lucide-react';

import { Button, Checkbox, IconButton, TextInput, VirtualRows } from '@app/components';
import { isSelectKey, navigationTarget } from '@app/hooks';

import type { MoveDirection, SetRow, SetSortColumn } from './manageSetsModel';
import UnsavedChangesPrompt from './UnsavedChangesPrompt';
import { useManageSets } from './useManageSets';

import './CardDatabase.css';

const ERROR_KEYS = {
  load: 'ManageSets.error.load',
  save: 'ManageSets.error.save',
  storageFull: 'CardDatabaseOverview.message.storageFull',
} as const;

const ROW_HEIGHT = 32;
const COLUMNS: SetSortColumn[] = ['code', 'longName', 'setType', 'releaseDate'];

const MOVES: Array<{ direction: MoveDirection; icon: ReactNode }> = [
  { direction: 'top', icon: <ChevronsUp size={18} aria-hidden /> },
  { direction: 'up', icon: <ChevronUp size={18} aria-hidden /> },
  { direction: 'down', icon: <ChevronDown size={18} aria-hidden /> },
  { direction: 'bottom', icon: <ChevronsDown size={18} aria-hidden /> },
];

export interface ManageSetsProps {
  onSaved?: () => void;
  onCancel?: () => void;
}

const ManageSets = ({ onSaved, onCancel }: ManageSetsProps) => {
  const { t } = useTranslation();
  const manage = useManageSets();
  const { select, toggleEnabled, selected } = manage;
  const sorted = manage.sort !== null;
  const noSelection = selected.size === 0;
  const rowIdPrefix = useId();
  const listRef = useListRef(null);
  const grid = useRef<HTMLDivElement>(null);
  const lastFocused = useRef<HTMLElement | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const rows = manage.visibleRows;
  const activeIndex = active === null ? -1 : rows.findIndex((r) => r.code === active);
  const rowId = (index: number) => `${rowIdPrefix}-row-${index}`;

  const renderRow = useCallback((row: SetRow, index: number, style: CSSProperties) => {
    const onClick = (e: MouseEvent) => {
      setActive(row.code);
      select(row.code, { toggle: e.ctrlKey || e.metaKey, range: e.shiftKey });
    };
    const classes = ['cardDatabase-setRow'];
    if (selected.has(row.code)) {
      classes.push('is-selected');
    }
    if (row.code === active) {
      classes.push('is-active');
    }
    return (
      <div
        id={`${rowIdPrefix}-row-${index}`}
        className={classes.join(' ')}
        style={style}
        role="row"
        aria-selected={selected.has(row.code)}
        onClick={onClick}
      >
        <span role="gridcell" className="cardDatabase-setCell is-check" onClick={(e) => e.stopPropagation()}>
          <Checkbox
            className="h-8 w-9 justify-center"
            checked={row.enabled}
            onChange={() => toggleEnabled(row.code)}
            label={<span className="sr-only">{row.code}</span>}
          />
        </span>
        <span role="gridcell" className="cardDatabase-setCell is-code">{row.code}</span>
        <span role="gridcell" className="cardDatabase-setCell is-name">{row.longName}</span>
        <span role="gridcell" className="cardDatabase-setCell">{row.setType}</span>
        <span role="gridcell" className="cardDatabase-setCell">{row.releaseDate}</span>
      </div>
    );
  }, [select, toggleEnabled, selected, active, rowIdPrefix]);

  const onGridKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) {
      return;
    }
    const toggle = e.ctrlKey || e.metaKey;
    if (toggle && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      manage.selectAll();
      return;
    }
    if (isSelectKey(e.key)) {
      e.preventDefault();
      const row = rows[activeIndex] ?? rows[0];
      if (row) {
        setActive(row.code);
        select(row.code, { toggle, range: e.shiftKey });
      }
      return;
    }
    const target = navigationTarget(e.key, activeIndex < 0 ? null : activeIndex, rows.length);
    if (target === null) {
      return;
    }
    e.preventDefault();
    setActive(rows[target].code);
    listRef.current?.scrollToRow({ index: target, align: 'smart' });
    if (!toggle) {
      select(rows[target].code, { range: e.shiftKey });
    }
  };

  const save = async () => {
    if (await manage.save()) {
      onSaved?.();
    }
  };

  const cancel = () => {
    manage.discard();
    onCancel?.();
  };

  const returnFocus = () => {
    lastFocused.current?.focus();
    // It can be gone or disabled by now, such as the checkbox of a row that has scrolled away.
    if (document.activeElement !== lastFocused.current) {
      grid.current?.focus();
    }
  };

  if (!manage.loading && manage.rows.length === 0) {
    return <div className="cardDatabase-empty">{t('ManageSets.empty')}</div>;
  }

  const many = selected.size > 1;

  return (
    <div
      className="cardDatabase-manageSets"
      onFocus={(e) => {
        if (e.currentTarget.contains(e.target)) { // Not the prompt, which React also reports here.
          lastFocused.current = e.target;
        }
      }}
    >
      <div className="cardDatabase-toolbar">
        <TextInput
          wrapperClassName="flex-1"
          placeholder={t('ManageSets.search')}
          aria-label={t('ManageSets.search')}
          value={manage.search}
          onChange={(e) => manage.setSearch(e.target.value)}
        />
        <Button onClick={manage.restoreDefault} title={t('ManageSets.tooltip.defaultOrder')}>
          {t('ManageSets.button.defaultOrder')}
        </Button>
      </div>

      <div className="cardDatabase-setsBody">
        <div className="cardDatabase-moves">
          {MOVES.map(({ direction, icon }) => (
            <IconButton
              key={direction}
              size="sm"
              label={t(`ManageSets.move.${direction}`)}
              disabled={noSelection || sorted}
              onClick={() => manage.move(direction)}
            >
              {icon}
            </IconButton>
          ))}
        </div>

        <div
          ref={grid}
          className="cardDatabase-setTable"
          role="grid"
          aria-label={t('ManageSets.label.sets')}
          aria-multiselectable
          aria-rowcount={rows.length}
          aria-activedescendant={activeIndex < 0 ? undefined : rowId(activeIndex)}
          tabIndex={0}
          onKeyDown={onGridKeyDown}
        >
          <div className="cardDatabase-setRow is-header" role="row">
            <span role="columnheader" className="cardDatabase-setCell is-check">{t('ManageSets.column.enabled')}</span>
            {COLUMNS.map((column) => {
              const active = manage.sort?.column === column;
              const arrow = active ? (manage.sort!.ascending ? ' ▲' : ' ▼') : '';
              return (
                <span
                  key={column}
                  role="columnheader"
                  aria-sort={active ? (manage.sort!.ascending ? 'ascending' : 'descending') : 'none'}
                  className={`cardDatabase-setCell is-${column}`}
                >
                  <button type="button" className="cardDatabase-sortButton" onClick={() => manage.cycleSort(column)}>
                    {t(`ManageSets.column.${column}`)}{arrow}
                  </button>
                </span>
              );
            })}
          </div>
          <VirtualRows items={rows} rowHeight={ROW_HEIGHT} renderRow={renderRow} role="rowgroup" listRef={listRef} />
        </div>
      </div>

      <div className="cardDatabase-actions">
        <Button onClick={() => (many ? manage.enableSelected(true) : manage.enableAll(true))}>
          {t(many ? 'ManageSets.button.enableSelected' : 'ManageSets.button.enableAll')}
        </Button>
        <Button onClick={() => (many ? manage.enableSelected(false) : manage.enableAll(false))}>
          {t(many ? 'ManageSets.button.disableSelected' : 'ManageSets.button.disableAll')}
        </Button>
      </div>

      {sorted && (
        <div className="cardDatabase-note" role="note">
          <div>{t('ManageSets.sortNote')}</div>
          <Button className="mt-2" onClick={manage.applySortAsPriority} title={t('ManageSets.tooltip.useSorting')}>
            {t('ManageSets.button.useSorting')}
          </Button>
        </div>
      )}

      <details className="cardDatabase-hints">
        <summary>{t('ManageSets.hints.title')}</summary>
        <p>{t('ManageSets.hints.selection')}</p>
        <p>{t('ManageSets.hints.deckEditor')}</p>
        <p>{t('ManageSets.hints.cardArt')}</p>
      </details>

      {manage.error && (
        <div className="cardDatabase-error" role="alert">
          {t(ERROR_KEYS[manage.error.key])}
        </div>
      )}

      <div className="cardDatabase-actions is-end">
        <Button variant="quiet" onClick={cancel} disabled={manage.saving}>{t('ManageSets.button.cancel')}</Button>
        <Button variant="primary" onClick={save} disabled={manage.saving || !manage.dirty}>
          {t('ManageSets.button.save')}
        </Button>
      </div>

      <UnsavedChangesPrompt
        dirty={manage.dirty}
        saving={manage.saving}
        title={t('ManageSets.unsaved.title')}
        message={t('ManageSets.unsaved.message')}
        keepLabel={t('ManageSets.unsaved.keep')}
        discardLabel={t('ManageSets.unsaved.discard')}
        onKeep={returnFocus}
        onDiscard={manage.discard}
      />
    </div>
  );
};

export default ManageSets;
