import i18next from 'i18next';
import ICU from 'i18next-icu';
import { ZoneName } from '@cockatrice/sockatrice';
import { CardAttribute } from '@cockatrice/sockatrice/generated';
import type { LogDescriptor } from '@cockatrice/datatrice';
import logText from './formatLogDescriptor.i18n.json';
import phaseText from '../../utils/phaseLabels.i18n.json';
import { phaseLabel } from '@app/utils';
import { formatLogDescriptor } from './formatLogDescriptor';
import { translatedLog, plain, p, n } from './logTranslation';

const actor = { id: 1, name: 'Alice' };
const other = { id: 2, name: 'Bob' };
const card = { actor, cardName: 'Bolt' };
const cases: [LogDescriptor, string][] = [
  [{ kind: 'cardMoved', params: {
    ...card, sourceOwner: actor, targetOwner: actor, startZone: 'hand', targetZone: 'table',
    position: -1, targetPosition: 0, sourceCount: 2, targetCount: 1, faceDown: false,
  } }, 'Alice puts Bolt into play from their hand.'],
  [{ kind: 'cardFlipped', params: { ...card, faceDown: true } }, 'Alice turns Bolt face-down.'],
  [{ kind: 'cardDestroyed', params: card }, 'Alice destroys Bolt.'],
  [{ kind: 'cardAttached', params: { ...card, detached: false, targetOwner: other, targetCardName: 'Bear' } },
    'Alice attaches Bolt to Bob\'s Bear.'],
  [{ kind: 'tokenCreated', params: { ...card, faceDown: false, pt: '2/2' } }, 'Alice creates token: Bolt (2/2).'],
  [{ kind: 'cardAttrChanged', params: { ...card, attribute: CardAttribute.AttrPT, value: '3/3', previousPT: '2/2' } },
    'Alice changes the PT of Bolt from 2/2 to 3/3.'],
  [{ kind: 'cardAttrChangedBulk', params: { actor, tapped: false } }, 'Alice untaps their permanents.'],
  [{ kind: 'cardCounterChanged', params: { ...card, counterId: 0, value: 1, previousValue: 3 } },
    'Alice removes 2 counters from Bolt (now 1).'],
  [{ kind: 'cardCounterChanged', params: { ...card, counterId: 0, value: 1, previousValue: 0 } },
    'Alice places 1 counter on Bolt (now 1).'],
  [{ kind: 'cardCounterChanged', params: { ...card, counterId: 0, value: 1500, previousValue: 0 } },
    'Alice places 1500 counters on Bolt (now 1500).'],
  [{ kind: 'counterSet', params: { actor, counterId: 0, counterName: 'life', value: 19, previousValue: 20 } },
    'Alice sets counter Life to 19 (-1).'],
  [{ kind: 'cardsDrawn', params: { actor, count: 2 } }, 'Alice draws 2 cards.'],
  [{ kind: 'cardsDrawn', params: { actor, count: 1 } }, 'Alice draws 1 card.'],
  [{ kind: 'cardUndoneDraw', params: card }, 'Alice undoes their last draw (Bolt).'],
  [{ kind: 'undoDrawFailed', params: { actor } }, 'Alice failed to undo their last draw.'],
  [{ kind: 'zoneShuffled', params: { actor } }, 'Alice shuffles their library.'],
  [{ kind: 'cardPeeked', params: { ...card, cardId: 5 } }, 'Alice peeks at face down card #5: Bolt.'],
  [{ kind: 'cardsRevealed', params: { actor, zoneName: 'hand', target: other, mode: 'top', count: 2, lend: false } },
    'Alice reveals 2 cards from their hand to Bob.'],
  [{ kind: 'cardsRevealed', params: { actor, zoneName: 'deck', target: null, mode: 'top', count: 1, lend: false } },
    'Alice reveals 1 card from their library.'],
  [{ kind: 'cardsRevealed', params: { actor, zoneName: 'table', target: other, mode: 'cards', count: 1, lend: false } },
    'Alice reveals 1 card from play to Bob.'],
  [{ kind: 'cardsRevealed', params: { actor, zoneName: 'grave', target: null, mode: 'cards', count: 2, lend: false } },
    'Alice reveals 2 cards from the graveyard.'],
  [{ kind: 'cardsRevealed', params: { actor, zoneName: 'deck', target: null, mode: 'zone', count: 0, lend: true } },
    'Alice lends their library to all players.'],
  [{ kind: 'zoneDumped', params: { actor, owner: other, zoneName: 'deck', count: 1 } },
    'Alice is looking at the top 1 card of Bob\'s library.'],
  [{ kind: 'zoneDumped', params: { actor, owner: actor, zoneName: 'deck', count: 3, isReversed: false } },
    'Alice is looking at the top 3 cards of their library.'],
  [{ kind: 'zoneDumped', params: { actor, owner: actor, zoneName: 'deck', count: 3, isReversed: true } },
    'Alice is looking at the bottom 3 cards of their library.'],
  [{ kind: 'zoneDumped', params: { actor, owner: other, zoneName: 'deck', count: 1, isReversed: true } },
    'Alice is looking at the bottom 1 card of Bob\'s library.'],
  [{ kind: 'zoneDumped', params: { actor, owner: other, zoneName: 'sb', count: -1 } }, 'Alice is looking at Bob\'s sideboard.'],
  [{ kind: 'cardMoved', params: {
    ...card, sourceOwner: actor, targetOwner: actor, startZone: 'sb', targetZone: 'hand',
    position: 0, targetPosition: 0, sourceCount: 2, targetCount: 1, faceDown: false,
  } }, 'Alice moves Bolt from sideboard to their hand.'],
  [{ kind: 'zonePropertiesChanged', params: { actor, zoneName: 'deck', reveal: true, look: false } },
    'Alice is now keeping the top card of their library revealed.'],
  [{ kind: 'activePhaseSet', params: { phase: 3 } }, 'It is now the first main phase.'],
  [{ kind: 'activePlayerSet', params: { actor } }, 'Alice\'s turn.'],
  [{ kind: 'turnReversed', params: { actor, reversed: true } }, 'Alice reversed turn order, now it\'s reversed.'],
  [{ kind: 'dieRolled', params: { actor, sides: 2, rolls: [1, 2] } }, 'Alice flips 2 coins. There are 1 heads and 1 tails.'],
  [{ kind: 'playerJoined', params: { actor } }, 'Alice has joined the game.'],
  [{ kind: 'playerLeft', params: { actor, reason: 2 } }, 'Alice has left the game (kicked by game host or moderator).'],
  [{ kind: 'gameStarted', params: {} }, 'The game has started.'],
  [{ kind: 'gameClosed', params: {} }, 'The game has been closed.'],
  [{ kind: 'replayStarted', params: { gameId: 7 } }, 'You are watching a replay of game #7.'],
  [{ kind: 'arrowCreated', params: {
    actor, sourceOwner: actor, targetOwner: other, sourceCardName: 'Bolt', targetCardName: 'Bear', playerTarget: false,
  } }, 'Alice points from their Bolt to Bob\'s Bear.'],
  [{ kind: 'playerConceded', params: { actor } }, 'Alice has conceded the game.'],
  [{ kind: 'playerUnconceded', params: { actor } }, 'Alice has unconceded the game.'],
  [{ kind: 'playerReady', params: { actor } }, 'Alice is ready to start the game.'],
  [{ kind: 'playerUnready', params: { actor } }, 'Alice is not ready to start the game any more.'],
  [{ kind: 'sideboardLocked', params: { actor } }, 'Alice has locked their sideboard.'],
  [{ kind: 'sideboardUnlocked', params: { actor } }, 'Alice has unlocked their sideboard.'],
  [{ kind: 'deckLoaded', params: { actor, hash: 'abc123' } }, 'Alice has loaded a deck (abc123).'],
];

async function translator() {
  const instance = i18next.createInstance().use(ICU);
  await instance.init({
    lng: 'en', resources: { en: { translation: { ...logText, ...phaseText } } }, interpolation: { escapeValue: false },
  });
  return instance;
}

describe('translated game-log descriptors', () => {
  it.each(cases)('preserves the English text and span text for %j', async (descriptor, expected) => {
    const instance = await translator();
    const result = formatLogDescriptor(descriptor, instance.t);
    expect(result.text).toBe(expected);
    expect(result.segments.map(segment => segment.text).join('')).toBe(expected);
  });

  it('shares every phase name with the phase track and translates unknown phases', async () => {
    const instance = await translator();
    for (let phase = 0; phase < 11; phase++) {
      expect(formatLogDescriptor({ kind: 'activePhaseSet', params: { phase } }, instance.t).text)
        .toBe(`It is now the ${phaseLabel(instance.t, phase, 'log')}.`);
    }
    expect(formatLogDescriptor({ kind: 'activePhaseSet', params: { phase: 99 } }, instance.t).text).toBe('It is now the phase 99.');
  });

  it('supports reordered/repeated placeholders and treats markup and token-like user names literally', async () => {
    const instance = await translator();
    instance.addResource('en', 'translation', 'sentence', '{value}: {actor}, {actor}.');
    const name = '<b>Alice</b>\uE0000\uE001';
    const result = translatedLog(instance.t, 'sentence', { actor: p(name), value: 19 });
    expect(result.text).toBe(`19: ${name}, ${name}.`);
    expect(result.segments.filter(segment => segment.kind === 'player')).toEqual([p(name), p(name)]);
    expect(result.segments[0]).toEqual(n('19'));
  });

  it.each(Object.values(ZoneName))('has a name for the zone %s wherever a line mentions one', async (zoneName) => {
    const instance = await translator();
    const lines: LogDescriptor[] = [
      { kind: 'zonePropertiesChanged', params: { actor, zoneName, reveal: true, look: false } },
      { kind: 'zoneDumped', params: { actor, owner: other, zoneName, count: -1 } },
      { kind: 'cardMoved', params: {
        ...card, sourceOwner: actor, targetOwner: actor, startZone: zoneName, targetZone: zoneName,
        position: 1, targetPosition: 1, sourceCount: 5, targetCount: 5, faceDown: false,
      } },
    ];
    for (const line of lines) {
      expect(formatLogDescriptor(line, instance.t).text).not.toMatch(/custom zone|GameLog/);
    }
  });

  it.each([
    ['hand', 'from their hand', 'from Bob\'s hand'],
    ['grave', 'from their graveyard', 'from Bob\'s graveyard'],
    ['sb', 'from sideboard', 'from Bob\'s sideboard'],
    ['table', 'from play', 'from Bob\'s battlefield'],
    ['rfg', 'from exile', 'from Bob\'s exile'],
    ['stack', 'from the stack', 'from Bob\'s stack'],
    ['constructor', 'from custom zone \'constructor\'', 'from Bob\'s custom zone \'constructor\''],
  ])('says whose %s a card came from', async (startZone, own, others) => {
    const instance = await translator();
    const from = (sourceOwner: typeof actor) => formatLogDescriptor({ kind: 'cardMoved', params: {
      ...card, sourceOwner, targetOwner: sourceOwner, startZone, targetZone: 'deck',
      position: 0, targetPosition: -1, sourceCount: 2, targetCount: 1, faceDown: false,
    } }, instance.t).text;
    expect(from(actor)).toBe(`Alice puts Bolt ${own} into their library.`);
    expect(from(other)).toBe(`Alice puts Bolt ${others} into Bob's library.`);
  });

  const judge = { id: 3, name: 'Carol' };
  it.each([
    [actor, 'table', 'table', 'Alice gives Bob control over Bolt.'],
    [other, 'table', 'table', 'Bob takes control of Bolt from Alice.'],
    [judge, 'table', 'table', 'Carol transfers control of Bolt from Alice to Bob.'],
    [actor, 'table', 'hand', 'Alice moves Bolt from play to Bob\'s hand.'],
    [other, 'table', 'hand', 'Bob moves Bolt from Alice\'s battlefield to their hand.'],
    [judge, 'rfg', 'grave', 'Carol puts Bolt from Alice\'s exile into Bob\'s graveyard.'],
    [actor, 'hand', 'table', 'Alice puts Bolt from their hand onto Bob\'s battlefield.'],
    [actor, 'hand', 'rfg', 'Alice moves Bolt from their hand to Bob\'s exile.'],
    [actor, 'hand', 'stack', 'Alice puts Bolt from their hand onto Bob\'s stack.'],
    [actor, 'hand', 'sb', 'Alice moves Bolt from their hand to Bob\'s sideboard.'],
    [judge, 'stack', 'constructor', 'Carol moves Bolt from Alice\'s stack to Bob\'s custom zone \'constructor\'.'],
  ] as const)('describes a move by %j from %s to %s', async (who, startZone, targetZone, expected) => {
    const instance = await translator();
    const result = formatLogDescriptor({ kind: 'cardMoved', params: {
      ...card, actor: who, sourceOwner: actor, targetOwner: other, startZone, targetZone,
      position: -1, targetPosition: -1, sourceCount: 2, targetCount: 1, faceDown: false,
    } }, instance.t);
    expect(result.text).toBe(expected);
    expect(result.segments.filter(segment => segment.kind === 'card')).toEqual([{ kind: 'card', text: 'Bolt' }]);
  });

  it('keeps the face-down status when a player takes control of an unknown card', async () => {
    const instance = await translator();
    const result = formatLogDescriptor({ kind: 'cardMoved', params: {
      actor: other, cardName: '', sourceOwner: actor, targetOwner: other, startZone: 'table', targetZone: 'table',
      position: -1, targetPosition: 0, sourceCount: 0, targetCount: 1, faceDown: true,
    } }, instance.t);
    expect(result.text).toBe('Bob takes control of a card (face down) from Alice.');
    expect(result.segments.some(segment => segment.kind === 'card')).toBe(false);
  });

  it.each([
    [-1, 'into'], [0, 'on top of'], [2, 'into'], [4, 'onto the bottom of'],
  ] as const)('preserves position %i in another player’s library', async (targetPosition, preposition) => {
    const instance = await translator();
    const result = formatLogDescriptor({ kind: 'cardMoved', params: {
      ...card, sourceOwner: actor, targetOwner: other, startZone: 'hand', targetZone: 'deck',
      position: -1, targetPosition, sourceCount: 2, targetCount: 5, faceDown: false,
    } }, instance.t);
    const position = targetPosition === 2 ? ' 3 cards from the top' : '';
    expect(result.text).toBe(`Alice puts Bolt from their hand ${preposition} Bob's library${position}.`);
  });

  it.each(['constructor', 'toString', '__proto__'])('shows a counter or zone called %s by that name', async (name) => {
    const instance = await translator();
    const text = (descriptor: LogDescriptor) => formatLogDescriptor(descriptor, instance.t).text;
    expect(text({ kind: 'counterSet', params: { actor, counterId: 9, counterName: name, value: 2, previousValue: 1 } }))
      .toBe(`Alice sets counter ${name} to 2 (+1).`);
    expect(text({ kind: 'zoneDumped', params: { actor, owner: actor, zoneName: name, count: -1 } }))
      .toBe(`Alice is looking at custom zone '${name}'.`);
    expect(text({ kind: 'zoneDumped', params: { actor, owner: other, zoneName: name, count: -1 } }))
      .toBe(`Alice is looking at Bob's custom zone '${name}'.`);
    expect(text({ kind: 'cardMoved', params: {
      ...card, sourceOwner: actor, targetOwner: actor, startZone: name, targetZone: 'hand',
      position: 0, targetPosition: 0, sourceCount: 2, targetCount: 1, faceDown: false,
    } })).toBe(`Alice moves Bolt from custom zone '${name}' to their hand.`);
  });

  it('localizes counter and fallback labels while keeping real card names hoverable', async () => {
    const instance = await translator();
    instance.addResourceBundle('fr', 'translation', { GameLog: {
      player: { number: 'Joueur {id}' }, cardDestroyed: { message: '{actor} détruit {card}.' },
    } });
    await instance.changeLanguage('fr');
    const result = formatLogDescriptor({ kind: 'cardDestroyed', params: { actor: { id: 9 }, cardName: 'Bolt' } }, instance.t);
    expect(result.text).toBe('Joueur 9 détruit Bolt.');
    expect(result.segments.find(segment => segment.kind === 'card')).toEqual({ kind: 'card', text: 'Bolt' });
  });

  it('lets a language choose its own plural and keeps players, cards and numbers styled', async () => {
    const instance = await translator();
    instance.addResourceBundle('fr', 'translation', { GameLog: {
      cardsDrawn: { message: '{actor} pioche {count, plural, one {# carte} other {# cartes}}.' },
      cardCounterChanged: { add: '{delta, plural, =1 {1 marqueur} other {# marqueurs}} sur {card} pour {actor} (total : {value}).' },
    } });
    await instance.changeLanguage('fr');
    const draw = (count: number) => formatLogDescriptor({ kind: 'cardsDrawn', params: { actor, count } }, instance.t);
    expect(draw(0).text).toBe('Alice pioche 0 carte.');
    expect(draw(2).segments).toEqual([p('Alice'), plain(' pioche '), n('2'), plain(' cartes.')]);
    expect(draw(1000).segments[2]).toEqual(n('1\u202f000'));
    const add = formatLogDescriptor({ kind: 'cardCounterChanged', params: {
      actor: { id: 1, name: 'Player 7' }, cardName: 'Borrowing 100,000 Arrows', counterId: 0, value: -1, previousValue: -2,
    } }, instance.t);
    expect(add.segments).toEqual([
      n('1'), plain(' marqueur sur '), { kind: 'card', text: 'Borrowing 100,000 Arrows' }, plain(' pour '), p('Player 7'),
      plain(' (total : '), n('-1'), plain(').'),
    ]);
  });
});
