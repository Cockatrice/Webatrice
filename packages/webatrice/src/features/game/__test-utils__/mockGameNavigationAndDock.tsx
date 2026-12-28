import { vi } from 'vitest';

// Import before Game in board-action specs only. Keep the real layout, turn
// bar, seats and dialogs. Navigation and chat have their own integration tests.
vi.mock('@app/feature-wrappers/layout', async (importOriginal) => {
  const { Layout } = await importOriginal<typeof import('@app/feature-wrappers/layout')>();
  return {
    Layout: (props: React.ComponentProps<typeof Layout>) => <Layout {...props} showNav={false} />,
  };
});

vi.mock('../components/GameDock/GameDock', () => ({ default: () => null }));
