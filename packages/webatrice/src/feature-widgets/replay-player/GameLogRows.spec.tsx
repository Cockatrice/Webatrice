import { act, fireEvent, screen } from '@testing-library/react';
import type { GameMessage } from '@cockatrice/datatrice';
import { makePlayerEntry, makePlayerProperties, makeUser } from '@cockatrice/datatrice/testing';

import { renderWithProviders } from '../../__test-utils__';
import { testI18n } from '../../__test-utils__/renderWithProviders';
import { GameLogRows } from './GameLogRows';

const first: GameMessage = {
  kind: 'chat',
  playerId: 1,
  senderName: 'Alice',
  message: 'first',
  timeReceived: new Date(2026, 9, 3, 14, 3, 9).getTime(),
};
const second: GameMessage = {
  kind: 'chat',
  playerId: 2,
  senderName: 'Bob',
  message: 'second',
  timeReceived: new Date(2026, 9, 3, 14, 3, 10).getTime(),
};
const third: GameMessage = {
  kind: 'chat',
  playerId: 3,
  senderName: 'Carol',
  message: 'third',
  timeReceived: new Date(2026, 9, 3, 14, 3, 11).getTime(),
};

describe('GameLogRows render stability', () => {
  afterEach(async () => {
    await act(async () => {
      await testI18n.changeLanguage('en-US');
    });
  });

  it('renders only a new row when a message is appended and keeps striping tied to row order', () => {
    const renderSender = vi.fn((name: string) => name);
    const props = {
      players: undefined,
      stampGameTime: false,
      renderSender,
    };
    const { rerender } = renderWithProviders(
      <GameLogRows {...props} messages={[first, second]} />,
    );

    expect(renderSender.mock.calls.map(([name]) => name)).toEqual(['Alice', 'Bob']);
    expect(screen.getByText('first').closest('div')).toHaveClass('bg-transparent');
    expect(screen.getByText('second').closest('div')).toHaveClass('bg-text-primary/5');

    rerender(<GameLogRows {...props} messages={[first, second, third]} />);

    expect(renderSender.mock.calls.map(([name]) => name)).toEqual(['Alice', 'Bob', 'Carol']);
    expect(screen.getByText('third').closest('div')).toHaveClass('bg-transparent');

    rerender(<GameLogRows {...props} messages={[second, first, third]} />);

    expect(renderSender).toHaveBeenCalledTimes(3);
    expect(screen.getByText('second').closest('div')).toHaveClass('bg-transparent');
    expect(screen.getByText('first').closest('div')).toHaveClass('bg-text-primary/5');
  });

  it('adds only the new line when a full log moves on, and drops old ones fifty at a time', () => {
    const messages = Array.from({ length: 1000 }, (_, i): GameMessage => ({
      kind: 'chat', playerId: 1, senderName: 'Alice', message: `line ${i}`, timeReceived: 0,
    }));
    const { container, rerender } = renderWithProviders(
      <GameLogRows messages={messages} players={undefined} stampGameTime={false} />,
    );
    const observer = new MutationObserver(() => undefined);
    observer.observe(container, { subtree: true, childList: true, attributes: true, characterData: true });
    const step = (next: GameMessage[]) => {
      rerender(<GameLogRows messages={next} players={undefined} stampGameTime={false} />);
      return observer.takeRecords().map((record) => [
        record.type,
        ...[...record.removedNodes].map((node) => `- ${node.textContent}`),
        ...[...record.addedNodes].map((node) => `+ ${node.textContent}`),
      ]);
    };
    expect(step([...messages.slice(1), first])).toEqual([['childList', '+ [14:03:09]Alice: first']]);
    expect(step([...messages.slice(2), first, second])).toEqual([['childList', '+ [14:03:10]Bob: second']]);
    const changes = step([...messages.slice(50), first, second, third]);
    expect(changes.slice(0, 50)).toEqual(messages.slice(0, 50).map((m) => ['childList', `- Alice: ${m.message}`]));
    expect(changes.slice(50)).toEqual([['childList', '+ [14:03:11]Carol: third']]);
    observer.disconnect();
  });

  it('shows no line of the last game or of a log since cleared', () => {
    const game = (name: string, first: number, count = 1000) => Array.from({ length: count }, (_, i): GameMessage => ({
      kind: 'chat', playerId: 1, senderName: name, message: `line ${first + i}`, timeReceived: 0,
    }));
    const alice = game('Alice', 0, 1010);
    const view = (messages: GameMessage[]) => <GameLogRows messages={messages} players={undefined} stampGameTime={false} />;
    const { container, rerender } = renderWithProviders(view(alice.slice(0, 1000)));
    const shown = () => container.textContent!.match(/\w+: line \d+/g) ?? [];
    const text = (messages: GameMessage[]) => messages.map((m) => `${m.senderName}: ${m.message}`);
    rerender(view(alice.slice(10)));
    expect(shown()).toEqual(text(alice));
    const bob = game('Bob', 0);
    rerender(view(bob));
    expect(shown()).toEqual(text(bob));
    rerender(view([]));
    expect(shown()).toEqual([]);
  });

  it('leaves rows alone when a player changes, and follows a name that arrives late', () => {
    const renderSender = vi.fn((name: string) => name);
    const message: GameMessage = { kind: 'chat', playerId: 1, message: 'hello', timeReceived: 0 };
    const messages = [message];
    const player = (pingSeconds: number, name: string) => ({
      1: makePlayerEntry({
        properties: makePlayerProperties({ playerId: 1, pingSeconds, userInfo: makeUser({ name }) }),
      }),
    });
    const view = (players: ReturnType<typeof player>) => (
      <GameLogRows messages={messages} players={players} stampGameTime={false} renderSender={renderSender} />
    );
    const { rerender } = renderWithProviders(view(player(1, 'Alice')));
    rerender(view(player(2, 'Alice')));
    expect(renderSender).toHaveBeenCalledTimes(1);
    rerender(view(player(2, 'Alicia')));
    expect(screen.getByText('hello').closest('div')).toHaveTextContent('Alicia: hello');
  });

  it('shows both owners without offering a preview of a hidden card', () => {
    const onCardHover = vi.fn();
    const onCardBigPreview = vi.fn();
    const message: GameMessage = {
      kind: 'event', playerId: 3, timeReceived: 0, message: 'obsolete fallback',
      descriptor: { kind: 'cardMoved', params: {
        actor: { id: 3, name: 'Carol' }, sourceOwner: { id: 1, name: 'Alice' }, targetOwner: { id: 2, name: 'Bob' },
        startZone: 'deck', targetZone: 'grave', cardName: '', faceDown: true,
        position: 0, targetPosition: -1, sourceCount: 5, targetCount: 1,
      } },
    };
    renderWithProviders(
      <GameLogRows messages={[message]} players={undefined} stampGameTime={false}
        onCardHover={onCardHover} onCardBigPreview={onCardBigPreview} />,
    );
    const hidden = screen.getByText(/the top card/);
    expect(hidden.closest('div')).toHaveTextContent('Carol puts the top card of Alice\'s library into Bob\'s graveyard face down.');
    fireEvent.mouseEnter(hidden);
    fireEvent.mouseDown(hidden, { button: 1 });
    expect(onCardHover).not.toHaveBeenCalled();
    expect(onCardBigPreview).not.toHaveBeenCalled();
  });

  it('keeps translated row contents subscribed to language changes', async () => {
    const message: GameMessage = {
      kind: 'event',
      playerId: 1,
      message: 'obsolete fallback',
      timeReceived: 0,
      descriptor: { kind: 'gameStarted', params: {} },
    };
    renderWithProviders(
      <GameLogRows messages={[message]} players={undefined} stampGameTime={false} />,
    );
    expect(screen.getByText('The game has started.')).toBeInTheDocument();

    testI18n.addResourceBundle('fr', 'translation', {
      GameLog: { gameStarted: { message: 'La partie commence.' } },
    }, true, true);
    await act(async () => {
      await testI18n.changeLanguage('fr');
    });

    expect(screen.getByText('La partie commence.')).toBeInTheDocument();
  });
});
