import { useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';

import { cx, tabKeyTarget } from '@app/utils';

import { tabIds } from './tabIds';

export interface TabItem<T extends string> {
  value: T;
  label: string;
  count?: number | null;
}

interface TabsProps<T extends string> {
  label: string;
  items: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Ties the tabs to a panel that uses `tabIds`. Without it they are a group of toggle buttons. */
  tabsId?: string;
  /** The arrow keys only move focus. Use this when leaving a tab throws away what the player typed there. */
  manual?: boolean;
}

export function Tabs<T extends string>({ label, items, value, onChange, tabsId, manual }: TabsProps<T>) {
  const tabs = tabsId !== undefined;
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  // The strip is one Tab stop: the focused tab while focus is in it, otherwise the selected one.
  const [focused, setFocused] = useState<T | null>(null);
  const tabStop = focused ?? value;

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const target = tabKeyTarget(event.key, index, items.length);
    if (!tabs || target === null) {
      return;
    }
    event.preventDefault();
    if (!manual) {
      onChange(items[target].value);
    }
    buttons.current[target]?.focus();
  };

  const onBlur = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setFocused(null);
    }
  };

  return (
    <div
      role={tabs ? 'tablist' : 'group'}
      aria-label={label}
      tabIndex={-1} // Firefox makes a strip that scrolls a tab stop of its own.
      onBlur={onBlur}
      className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border-subtle px-5"
    >
      {items.map((item, index) => (
        <button
          key={item.value}
          ref={(element) => {
            buttons.current[index] = element;
          }}
          type="button"
          role={tabs ? 'tab' : undefined}
          id={tabs ? tabIds(tabsId, item.value).tab : undefined}
          aria-selected={tabs ? item.value === value : undefined}
          aria-controls={tabs ? tabIds(tabsId, item.value).panel : undefined}
          aria-pressed={tabs ? undefined : item.value === value}
          tabIndex={tabs ? (item.value === tabStop ? 0 : -1) : undefined}
          onFocus={() => setFocused(item.value)}
          onKeyDown={(event) => onKeyDown(event, index)}
          onClick={() => onChange(item.value)}
          className={cx(
            'inline-flex h-9 shrink-0 items-center gap-1.5 border-b-2 px-2.5 text-[13px] font-medium',
            item.value === value ? 'border-accent text-text-primary' : 'border-transparent text-text-muted hover:text-text-primary',
            'focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
          )}
        >
          {item.label}
          {item.count != null && <span className="font-mono text-[11px] tabular-nums text-text-muted">{item.count}</span>}
        </button>
      ))}
    </div>
  );
}
