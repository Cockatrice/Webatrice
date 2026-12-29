import { screen, fireEvent } from '@testing-library/react';

import { cockatriceXmlParser, dexieService } from '@app/services';
import { renderGameView } from '../../__test-utils__/renderGameView';
import type { GameDialogs } from '../../hooks/useGameDialogs';
import CreateTokenDialog from './CreateTokenDialog';

// Self-sources its open state + submit/cancel handlers from GameDialogsContext.
// createTokenOpen=true = open.
function render(dialogs: Partial<GameDialogs> = {}) {
  return renderGameView(<CreateTokenDialog />, {
    gameDialogs: { createTokenOpen: true, ...dialogs },
  });
}

describe('CreateTokenDialog', () => {
  it('submits the trimmed name, selected color, P/T, annotation, and flags', async () => {
    const handleCreateTokenSubmit = vi.fn();
    await render({ handleCreateTokenSubmit });

    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: '  Goblin  ' },
    });
    fireEvent.change(screen.getByLabelText('P/T'), {
      target: { value: '1/1' },
    });
    fireEvent.change(screen.getByLabelText('Annotation'), {
      target: { value: 'ETB' },
    });
    fireEvent.click(screen.getByRole('button', { name: /create/i }));

    // Default color is White ('w') to match desktop DlgCreateToken default.
    expect(handleCreateTokenSubmit).toHaveBeenCalledWith({
      name: 'Goblin',
      color: 'w',
      pt: '1/1',
      annotation: 'ETB',
      destroyOnZoneChange: true,
      faceDown: false,
      providerId: '',
    });
  });

  it('keeps a token selectable when its type contains nested XML', async () => {
    const { tokens } = cockatriceXmlParser.parseSource(`
      <cockatrice_tokens><card><name>Wolf</name><prop><type><b>Creature</b></type></prop></card></cockatrice_tokens>
    `);
    vi.spyOn(dexieService.tokens, 'toArray').mockResolvedValueOnce(tokens);
    await render();
    fireEvent.click(screen.getByRole('button', { name: 'Wolf' }));
    expect(screen.getByLabelText('Name')).toHaveValue('Wolf');
  });

  it('requires a non-empty name', async () => {
    const handleCreateTokenSubmit = vi.fn();
    await render({ handleCreateTokenSubmit });

    fireEvent.click(screen.getByRole('button', { name: /create/i }));

    expect(handleCreateTokenSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/name is required/i)).toBeInTheDocument();
  });

  it('caps the name input at the desktop max (255 chars)', async () => {
    await render();

    const input = screen.getByLabelText('Name') as HTMLInputElement;
    const longInput = 'x'.repeat(300);
    fireEvent.change(input, { target: { value: longInput } });

    expect(input.value.length).toBeLessThanOrEqual(255);
  });

  it('toggles the destroyOnZoneChange checkbox off when unchecked', async () => {
    const handleCreateTokenSubmit = vi.fn();
    await render({ handleCreateTokenSubmit });

    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Persistent' },
    });
    fireEvent.click(
      screen.getByRole('checkbox', { name: /destroy token when it leaves the table/i }),
    );
    fireEvent.click(screen.getByRole('button', { name: /create/i }));

    expect(handleCreateTokenSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ destroyOnZoneChange: false }),
    );
  });

  it('fires the close handler when Cancel is clicked', async () => {
    const closeCreateToken = vi.fn();
    await render({ closeCreateToken });

    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));

    expect(closeCreateToken).toHaveBeenCalled();
  });
});
