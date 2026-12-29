import { act } from '@testing-library/react';

import { renderWithProviders } from '../../../__test-utils__';

// Let the mock card lookups and preference loads triggered by mounting finish
// before interacting with the board. Tests of the loading state render directly.
export function renderGameView(...args: Parameters<typeof renderWithProviders>) {
  return act(async () => renderWithProviders(...args));
}
