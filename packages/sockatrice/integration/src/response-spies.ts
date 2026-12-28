import { vi } from 'vitest';
import { getMockResponse as getResponse } from '../../src/testing/setup';

// The response proxy creates a spy for each method. Keep Vitest's deep mock
// typing local to these specs so the public testing API still accepts plain callbacks.
export function getMockResponse() {
  return vi.mocked(getResponse(), { deep: true });
}
