import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';

import { useListboxCombobox } from '@app/hooks';
import { Images } from '@app/images';
import { cx } from '@app/utils';

import { findTyped, isTyping } from '../../utils/typeahead';
import { AnchoredPopover } from '../AnchoredPopover/AnchoredPopover';

export interface FlagOption {
  value: string;
  label: string;
  /** Shown under the label and read out with it. Typing a name ignores it. */
  note?: string;
  flag?: ReactNode;
}

export interface FlagPickerProps {
  label: string;
  value: string;
  /** Must include the current value. */
  options: FlagOption[];
  onChange: (value: string) => void;
  onBlur?: () => void;
  /** Shows the flag alone, leaving the label and chosen name to screen readers. */
  compact?: boolean;
}

// Longer than a menu's: on a closed field, losing the start of a name would pick the wrong option.
const TYPING_TIMEOUT = 750;

export function Flag({ country }: { country: string }) {
  return <img className="w-[1.5em] shrink-0" src={Images.Countries[country.toLowerCase()]} alt="" />;
}

// Focus stays on the field while its list is open, so closing never has to move it back.
export function FlagPicker({ label, value, options, onChange, onBlur, compact }: FlagPickerProps) {
  const fieldId = useId();
  const field = useRef<HTMLButtonElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const [active, setActive] = useState(-1);
  const open = active >= 0;
  const selected = options.findIndex((option) => option.value === value);

  const highlight = (index: number) => {
    typed.current.text = '';
    setActive(index);
  };
  const close = () => highlight(-1);
  const choose = (index: number) => {
    if (index !== selected) {
      onChange(options[index].value);
    }
  };
  const accept = (index: number) => {
    choose(index);
    close();
  };
  const { listboxId, inputProps, getOptionProps, showActive } = useListboxCombobox({
    count: options.length,
    open,
    highlight: active,
    onHighlightChange: highlight,
    onAccept: accept,
    onClose: close,
  });

  const onKeyDown = (event: KeyboardEvent) => {
    const { key } = event;
    const startsWithSpace = key === ' ' && !isTyping(typed.current, TYPING_TIMEOUT);
    if (open && key === 'Tab') {
      close();
    } else if (!open && (startsWithSpace || ['Enter', 'ArrowDown', 'ArrowUp'].includes(key))) {
      highlight(selected);
    } else if (open && (key === 'Home' || key === 'End')) {
      highlight(key === 'Home' ? 0 : options.length - 1);
    } else if (key.length === 1 && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const labels = options.map((option) => option.label);
      const match = startsWithSpace ? -1 : findTyped(typed.current, key, labels, open ? active : selected, TYPING_TIMEOUT);
      if (match < 0) {
        typed.current.text = '';
        if (open && key === ' ') {
          accept(active);
        }
      } else if (open) {
        setActive(match);
      } else {
        choose(match);
      }
    } else {
      inputProps.onKeyDown(event as KeyboardEvent<HTMLElement>);
      return;
    }
    event.preventDefault();
  };

  return (
    // A press in the list, on its scrollbar say, must leave focus on the field.
    <div onMouseDown={(event) => open && event.preventDefault()}>
      <label htmlFor={fieldId} className={compact ? 'sr-only' : 'block text-xs font-medium text-text-muted mb-1'}>{label}</label>
      <button
        {...inputProps}
        ref={field}
        id={fieldId}
        type="button"
        aria-autocomplete="none"
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        onKeyDown={onKeyDown}
        onClick={() => {
          field.current?.focus(); // Safari doesn't focus a button that is clicked.
          highlight(open ? -1 : selected);
        }}
        onBlur={() => {
          close();
          onBlur?.();
        }}
        className={cx(
          'flex w-full items-center gap-2 px-3 py-2 rounded-md text-sm text-left text-text-primary bg-bg-elevated transition-colors',
          'border border-border-control hover:border-text-muted focus:outline-hidden focus:ring-1 focus:border-accent focus:ring-accent',
        )}
      >
        {options[selected]?.flag}
        <span className={compact ? 'sr-only' : 'flex-1 truncate'}>
          {options[selected]?.label}
          {options[selected]?.note && `, ${options[selected].note}`}
        </span>
        <ChevronDown size={14} className="shrink-0 text-text-muted" aria-hidden />
      </button>
      {open && (
        <AnchoredPopover anchor={field} onClose={close} onResize={showActive} className="min-w-[var(--anchor-width)]">
          <ul id={listboxId} role="listbox" aria-label={label} className="select-none py-1 text-sm">
            {options.map((option, index) => (
              <li
                key={option.value}
                {...getOptionProps(index)}
                aria-selected={index === selected}
                className={cx(
                  'flex cursor-pointer items-center gap-2 px-3 py-2 [@media(pointer:coarse)]:py-3',
                  index === selected
                    ? 'bg-accent/20 text-text-primary'
                    : 'text-text-secondary hover:bg-bg-elevated hover:text-text-primary',
                  index === active && 'ring-1 ring-inset ring-accent',
                )}
              >
                {option.flag}
                <span className="flex-1 [overflow-wrap:anywhere]">
                  {option.label}
                  {option.note && <> <span className="block text-xs text-text-muted">{option.note}</span></>}
                </span>
                {index === selected && <Check size={14} className="shrink-0 text-accent" aria-hidden />}
              </li>
            ))}
          </ul>
        </AnchoredPopover>
      )}
    </div>
  );
}
