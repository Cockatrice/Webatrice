import { StrictMode, useRef } from 'react';
import { screen } from '@testing-library/react';

import { renderWithProviders } from '../../__test-utils__';

import NewSetsPrompt from './NewSetsPrompt';

const Host = ({ codes }: { codes: string[] }) => {
  const done = useRef<HTMLButtonElement>(null);
  return (
    <StrictMode>
      <button disabled>Import cards</button>
      <NewSetsPrompt codes={codes} onAnswer={vi.fn()} returnFocusTo={done} />
      <button ref={done}>Done</button>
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
