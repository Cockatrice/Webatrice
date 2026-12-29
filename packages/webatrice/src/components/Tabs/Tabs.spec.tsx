import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { tabKeyTarget } from '@app/utils';

import { tabIds } from './tabIds';
import { Tabs } from './Tabs';

function Harness({ manual }: { manual?: boolean }) {
  const [value, setValue] = useState('three');
  const items = ['one', 'two', 'three'].map((name) => ({ value: name, label: name }));
  return (
    <>
      <Tabs tabsId="test" label="Tabs" items={items} value={value} onChange={setValue} manual={manual} />
      <input aria-label="field" />
    </>
  );
}

describe('Tabs', () => {
  it.each([
    [true, 'three'], [false, 'one'],
  ])('is one Tab stop, and coming back lands on the selected tab (manual: %s)', async (manual, selected) => {
    const user = userEvent.setup();
    render(<Harness manual={manual} />);
    await user.tab();
    expect(screen.getByRole('tab', { name: 'three' })).toHaveFocus();

    await user.keyboard('{Home}');
    expect(screen.getByRole('tab', { name: 'one' })).toHaveFocus();
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent(selected);

    await user.tab();
    expect(screen.getByRole('textbox', { name: 'field' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('tab', { name: selected })).toHaveFocus();
    await user.tab({ shift: true });
    expect(document.body).toHaveFocus();
  });
});

describe('tabKeyTarget', () => {
  it('moves with the arrows, wrapping at both ends, and jumps with Home and End', () => {
    expect(tabKeyTarget('ArrowRight', 0, 3)).toBe(1);
    expect(tabKeyTarget('ArrowRight', 2, 3)).toBe(0);
    expect(tabKeyTarget('ArrowLeft', 0, 3)).toBe(2);
    expect(tabKeyTarget('Home', 2, 3)).toBe(0);
    expect(tabKeyTarget('End', 0, 3)).toBe(2);
  });

  it('ignores other keys', () => {
    expect(tabKeyTarget('Enter', 1, 3)).toBeNull();
    expect(tabKeyTarget('ArrowDown', 1, 3)).toBeNull();
  });
});

describe('tabIds', () => {
  it('ties each tab to the one panel', () => {
    expect(tabIds('logs', 'game')).toEqual({ tab: 'logs-tab-game', panel: 'logs-panel' });
  });
});
