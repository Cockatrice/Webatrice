import { StrictMode, useRef } from 'react';
import { screen } from '@testing-library/react';

import { renderWithProviders } from '../../__test-utils__';

import NewSetsPrompt from './NewSetsPrompt';

const Host = ({ codes, busy = false }: { codes: string[]; busy?: boolean }) => {
  const done = useRef<HTMLButtonElement>(null);
  return (
    <StrictMode>
      <div role="dialog" tabIndex={-1}>
        <button role="tab" aria-selected={false}>Import cards</button>
        <button role="tab" aria-selected>Loaded data</button>
        <NewSetsPrompt codes={codes} error={null} onAnswer={vi.fn()} returnFocusTo={done} />
        <button ref={done} disabled={busy}>Done</button>
      </div>
    </StrictMode>
  );
};

it('takes focus with its question, then hands focus to a control that still works', () => {
  const { rerender } = renderWithProviders(<Host codes={[]} />);
  expect(document.body).toHaveFocus();

  rerender(<Host codes={['ABC']} />);
  expect(screen.getByRole('button', { name: 'CardDatabaseOverview.newSets.yes' })).toHaveFocus();
  expect(screen.getByRole('alertdialog', { name: 'CardDatabaseOverview.newSets.title' }))
    .toHaveAccessibleDescription('CardDatabaseOverview.newSets.text');

  rerender(<Host codes={[]} />);
  expect(screen.getByRole('button', { name: 'Done' })).toHaveFocus();
});

it('hands focus to the selected tab while its own control is disabled', () => {
  const { rerender } = renderWithProviders(<Host codes={['ABC']} busy />);
  rerender(<Host codes={[]} busy />);
  expect(screen.getByRole('tab', { name: 'Loaded data' })).toHaveFocus();
});

it('leaves focus alone when the player has already moved on', () => {
  const { rerender } = renderWithProviders(<Host codes={['ABC']} />);
  screen.getByRole('tab', { name: 'Import cards' }).focus();
  rerender(<Host codes={[]} />);
  expect(screen.getByRole('tab', { name: 'Import cards' })).toHaveFocus();
});
