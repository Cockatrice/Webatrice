import { screen } from '@testing-library/react';

import { renderWithProviders } from '../../__test-utils__';
import ReplayShareCodeDialog from './ReplayShareCodeDialog';

it('is described by its message and the code, starting on the copy button', () => {
  renderWithProviders(<ReplayShareCodeDialog code="1-abc" onClose={() => {}} />);
  const dialog = screen.getByRole('dialog', { name: 'Replays.share.codeTitle' });
  expect(dialog).toHaveAccessibleDescription('Replays.share.codeMessage 1-abc');
  expect(screen.getByRole('button', { name: 'Replays.share.copy' })).toHaveFocus();
});
