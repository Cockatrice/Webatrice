import { screen } from '@testing-library/react';

import { useSettings, settingsStore } from '../hooks/useSettings';
import { LoadingState } from '../hooks/useSharedStore';
import { renderWithProviders } from './renderWithProviders';

function SettingsStatus() {
  return <output aria-label="Settings">{useSettings().status}</output>;
}

it('starts with settings ready even on the first unit render', () => {
  renderWithProviders(<SettingsStatus />);
  expect(screen.getByRole('status', { name: 'Settings' })).toHaveTextContent(LoadingState.READY);
});

it('can exercise the initial load by resetting settings before rendering', async () => {
  settingsStore.reset();
  renderWithProviders(<SettingsStatus />);
  expect(screen.getByRole('status', { name: 'Settings' })).toHaveTextContent(LoadingState.LOADING);
  expect(await screen.findByText(LoadingState.READY)).toBeInTheDocument();
});
