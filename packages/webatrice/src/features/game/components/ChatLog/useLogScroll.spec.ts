import { renderHook } from '@testing-library/react';

import { useLogScroll } from './useLogScroll';

const VIEW = 200;
const LINE = 20;

/** A log with just enough layout: lines of equal height, a clamped scroll position and scroll events only when told. */
function setupLog(count: number) {
  let height = LINE;
  let messages = count;
  let top = 0;
  const list = document.createElement('div');
  const content = list.appendChild(document.createElement('div'));
  const max = () => Math.max(0, content.children.length * height - VIEW);
  const add = (lines: number) => {
    for (let i = 0; i < lines; i++) {
      const row = content.appendChild(document.createElement('p'));
      row.getBoundingClientRect = () => {
        const y = [...content.children].indexOf(row) * height - list.scrollTop;
        return new DOMRect(0, y, 100, height);
      };
    }
  };
  add(count);
  content.getBoundingClientRect = () => new DOMRect(0, -list.scrollTop, 100, content.children.length * height);
  list.getBoundingClientRect = () => new DOMRect(0, 0, 100, VIEW);
  Object.defineProperties(list, {
    clientHeight: { value: VIEW },
    scrollHeight: { get: () => max() + VIEW },
    scrollTop: { get: () => Math.min(top, max()), set: (value: number) => (top = Math.min(Math.max(0, value), max())) },
  });
  document.body.append(list);

  let resized: () => void = () => undefined;
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) {
      resized = callback;
    }
    observe() {}
    disconnect() {}
  });
  const listRef = { current: list };
  const { result, rerender } = renderHook((props: { messages: object[] }) => useLogScroll({ listRef, ...props, visible: true }), {
    initialProps: { messages: Array<object>(count).fill({}) },
  });
  return {
    list,
    rows: () => [...content.children],
    y: (row: Element) => row.getBoundingClientRect().top,
    atNewest: () => list.scrollTop === max(),
    scrollTo: (value: number) => {
      list.scrollTop = value;
      result.current();
    },
    scrollEvent: () => result.current(),
    /** One update of the log, as React commits it: old lines out, new ones in. */
    update: (dropped: number, added: number) => {
      [...content.children].slice(0, dropped).forEach((row) => row.remove());
      add(added);
      messages += added - dropped;
      rerender({ messages: Array<object>(messages).fill({}) });
    },
    /** Counts the first lines as dropped but still shown. */
    showExtra: (lines: number) => {
      messages -= lines;
      rerender({ messages: Array<object>(messages).fill({}) });
    },
    /** Draws the whole log again, as going back in a replay does. */
    rebuild: (lines: number) => {
      content.replaceChildren();
      add(lines);
      messages = lines;
      rerender({ messages: Array<object>(messages).fill({}) });
    },
    setLineHeight: (value: number) => {
      height = value;
    },
    resized: () => resized(),
  };
}

describe('useLogScroll', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('follows the newest line when the number of lines stays the same', () => {
    const log = setupLog(100);
    expect(log.atNewest()).toBe(true);
    log.setLineHeight(30);
    log.update(1, 1);
    expect(log.atNewest()).toBe(true);
  });

  it('keeps following when a scroll event arrives after the lines have grown and before the resize is reported', () => {
    const log = setupLog(100);
    log.setLineHeight(30);
    log.scrollEvent();
    log.resized();
    expect(log.atNewest()).toBe(true);
  });

  it.each([['arrive', 0, 3], ['drop off fifty at a time', 50, 1]])('holds the line being read when others %s', (_name, dropped, added) => {
    const log = setupLog(200);
    log.scrollTo(60 * LINE + 7);
    const reading = log.rows()[60];
    log.update(dropped, added);
    expect(log.y(reading)).toBe(-7);
  });

  it('holds the line being read when dropping lines pulls the scroll position back to the end', () => {
    const log = setupLog(200);
    log.scrollTo(180 * LINE);
    const reading = log.rows()[180];
    log.update(50, 1);
    expect(log.y(reading)).toBe(0);
  });

  it('holds the first line that is left when the ones above it in view drop off', () => {
    const log = setupLog(200);
    log.scrollTo(45 * LINE);
    const left = log.rows()[50];
    log.update(50, 1);
    // It can't stay lower down the view, as nothing is left to show above it.
    expect(log.rows()[0]).toBe(left);
    expect(log.list.scrollTop).toBe(0);
  });

  it('goes to the oldest line when everything in view has dropped off', () => {
    const log = setupLog(200);
    log.scrollTo(20 * LINE);
    log.update(50, 1);
    expect(log.list.scrollTop).toBe(0);
  });

  it('stays at the same place when a replay goes back and draws the log again', () => {
    const log = setupLog(200);
    log.scrollTo(60 * LINE + 7);
    log.rebuild(190);
    expect(log.list.scrollTop).toBe(60 * LINE + 7);
    log.rebuild(180);
    expect(log.list.scrollTop).toBe(60 * LINE + 7);
  });

  it('allows for the extra older lines that go when the log is drawn again', () => {
    const log = setupLog(200);
    log.showExtra(30);
    log.scrollTo(100 * LINE);
    log.rebuild(170);
    expect(log.list.scrollTop).toBe(70 * LINE);
  });

  it('ends at the newest line, and follows it, when the log drawn again is shorter than the place', () => {
    const log = setupLog(200);
    log.scrollTo(150 * LINE);
    log.rebuild(40);
    expect(log.atNewest()).toBe(true);
    log.update(0, 5);
    expect(log.atNewest()).toBe(true);
  });

  it('forgets the last place read once it follows the newest line', () => {
    const log = setupLog(200);
    log.scrollTo(60 * LINE);
    log.scrollTo(190 * LINE);
    log.update(50, 60);
    log.scrollTo(60 * LINE);
    const reading = log.rows()[60];
    log.update(0, 1);
    expect(log.y(reading)).toBe(0);
  });

  it('holds the line being read when the text size changes', () => {
    const log = setupLog(200);
    log.scrollTo(60 * LINE);
    const reading = log.rows()[60];
    log.setLineHeight(26);
    // Left over from the scroll above. The lines have grown, but the resize is not reported yet.
    log.scrollEvent();
    log.resized();
    expect(log.y(reading)).toBe(0);
  });

  it('keeps a scroll the browser has not reported yet', () => {
    const log = setupLog(200);
    log.scrollTo(60 * LINE);
    log.list.scrollTop = 70 * LINE;
    const reading = log.rows()[70];
    log.update(50, 1);
    expect(log.y(reading)).toBe(0);
  });

  it('follows again when lines arrive before the browser reports a scroll back to the end', () => {
    const log = setupLog(200);
    log.scrollTo(60 * LINE);
    log.list.scrollTop = 190 * LINE;
    log.update(0, 60);
    expect(log.atNewest()).toBe(true);
  });

  it('follows again once the player scrolls back to the end', () => {
    const log = setupLog(200);
    log.scrollTo(60 * LINE);
    log.scrollTo(190 * LINE);
    log.update(1, 1);
    expect(log.atNewest()).toBe(true);
  });
});
