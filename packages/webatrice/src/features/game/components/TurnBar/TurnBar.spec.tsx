import { fireEvent, screen, within } from '@testing-library/react';
import { Phase } from '@cockatrice/datatrice';

import { createMockWebClient, renderWithProviders } from '../../../../__test-utils__';
import { buildSeatGameState } from '../../__test-utils__/seatFixtures';
import TurnBar from './TurnBar';

describe('TurnBar', () => {
  it.each([
    { role: 'active player', local: 1, pass: true, filled: true, locked: false },
    { role: 'other player', local: 2, pass: true, filled: false, locked: true },
    { role: 'judge', local: -1, judge: true, pass: true, filled: false, locked: false },
    { role: 'spectator', local: -1, pass: false, filled: false, locked: true },
    { role: 'conceded player still marked active', local: 1, conceded: true, pass: false, filled: false, locked: false },
  ])('distinguishes turn ownership from each permission for a $role', ({ local, judge, conceded, pass, filled, locked }) => {
    const preloadedState = buildSeatGameState({
      localPlayerId: local,
      activePlayerId: 1,
      spectator: local === -1,
      judge,
      seats: [{ playerId: 1 }, { playerId: 2 }],
    });
    const game = preloadedState.games!.games![1]!;
    game.players[1].properties.conceded = conceded ?? false;
    const webClient = createMockWebClient();
    renderWithProviders(<TurnBar />, { preloadedState, webClient });

    const button = screen.getByRole('button', { name: /^Pass turn/ });
    expect(button.hasAttribute('disabled')).toBe(!pass);
    expect(button.classList.contains('turn-pass--local')).toBe(filled);
    const phases = screen.getByRole('navigation');
    expect(within(phases).getByRole('button', { name: 'Draw' }).getAttribute('aria-disabled')).toBe(locked ? 'true' : null);
    expect(within(phases).getByTitle('PhaseTrack.activePlayerOnly').classList.contains('invisible')).toBe(!locked);
    fireEvent.click(button);
    expect(webClient.request.game.nextTurn).toHaveBeenCalledTimes(pass ? 1 : 0);
  });

  it.each([[Phase.Untap, 'Untap'], [Phase.Draw, 'Draw']] as const)(
    'keeps the action hint on the button and out of the current step name for phase %i',
    (phase, label) => {
      const preloadedState = buildSeatGameState({ localPlayerId: 1, seats: [{ playerId: 1 }] });
      preloadedState.games!.games![1]!.activePhase = phase;
      renderWithProviders(<TurnBar />, { preloadedState });
      expect(screen.getByTitle(label)).toHaveTextContent(label);
      expect(screen.getByRole('button', { current: 'step' })).toHaveAttribute('title', expect.stringContaining('click'));
    },
  );
});
