import type { GameMessage } from '@cockatrice/datatrice';

import { FULL_LOG_SIZE, LOG_CHUNK_SIZE, chunkLog, type ChunkedLog } from './logChunks';

const CAP = FULL_LOG_SIZE;

const line = (i: number): GameMessage => ({ kind: 'chat', playerId: 1, message: `line ${i}`, timeReceived: i });
const linesFrom = (first: number, count: number) => Array.from({ length: count }, (_, i) => line(first + i));
const flat = (log: ChunkedLog) => log.chunks.flatMap((chunk) => chunk.messages);

/** The chunk and position each line is drawn at. */
const places = (log: ChunkedLog) => new Map(log.chunks.flatMap(
  (chunk) => chunk.messages.map((message, i) => [message, `${chunk.index}:${chunk.start + i}`] as const),
));

describe('chunkLog', () => {
  it('has no chunks for an empty log', () => {
    expect(chunkLog([]).chunks).toEqual([]);
  });

  it('keeps every line once and in order', () => {
    const messages = linesFrom(0, 2 * LOG_CHUNK_SIZE + 1);
    const log = chunkLog(messages);
    expect(flat(log)).toEqual(messages);
    expect(log.chunks.map((chunk) => chunk.messages.length)).toEqual([LOG_CHUNK_SIZE, LOG_CHUNK_SIZE, 1]);
  });

  it('reuses every chunk a new line does not touch', () => {
    const messages = linesFrom(0, LOG_CHUNK_SIZE + 1);
    const before = chunkLog(messages);
    const after = chunkLog([...messages, line(CAP)], before);
    expect(after.chunks[0]).toBe(before.chunks[0]);
    expect(after.chunks[1]).not.toBe(before.chunks[1]);
  });

  it('keeps each line in place through three full turnovers of a capped log', () => {
    let messages = linesFrom(0, CAP);
    let log = chunkLog(messages);
    for (let i = 0; i < 3 * CAP; i++) {
      const before = log;
      messages = [...messages.slice(1), line(CAP + i)];
      log = chunkLog(messages, before);
      if (i % 97 === 0) {
        const drawn = places(before);
        const redrawn = places(log);
        expect(messages.slice(0, -1).filter((message) => redrawn.get(message) !== drawn.get(message))).toEqual([]);
      }
      expect(flat(log).slice(-CAP)).toStrictEqual(messages);
      expect(flat(log).length).toBeLessThan(CAP + LOG_CHUNK_SIZE);
      expect(log.chunks.filter((chunk) => !before.chunks.includes(chunk))).toHaveLength(1);
    }
  });

  it('drops the oldest lines a whole chunk at a time', () => {
    const lines = linesFrom(0, CAP + LOG_CHUNK_SIZE);
    const after = (dropped: number) => lines.slice(dropped, dropped + CAP);
    const nearly = chunkLog(after(LOG_CHUNK_SIZE - 1), chunkLog(after(0)));
    expect(flat(nearly)[0]).toBe(lines[0]);
    expect(flat(chunkLog(after(LOG_CHUNK_SIZE), nearly))).toEqual(after(LOG_CHUNK_SIZE));
  });

  it('follows a burst that drops several chunks at once', () => {
    const messages = linesFrom(0, CAP);
    const before = chunkLog(messages);
    const next = [...messages.slice(275), ...linesFrom(CAP, 275)];
    const after = chunkLog(next, before);
    expect(flat(after)).toEqual([...messages.slice(250, 275), ...next]);
    for (const message of messages.slice(275)) {
      expect(places(after).get(message)).toBe(places(before).get(message));
    }
  });

  describe('with dropped lines still shown', () => {
    const lines = linesFrom(0, CAP + 30);
    const log = chunkLog(lines.slice(30), chunkLog(lines.slice(0, CAP)));
    const other = linesFrom(5000, CAP);

    it('shows them only while the log is full', () => {
      expect(flat(log)).toEqual(lines);
    });

    it.each<[string, GameMessage[]]>([
      ['cleared', []],
      ['replaced by a shorter one, as when a replay is rewound', other.slice(0, 60)],
      ['replaced by another full one, as when another game is shown', other],
      ['read again from an earlier point with the same number of lines', linesFrom(10, CAP)],
      ['cut to its newest lines', lines.slice(CAP)],
      ['missing its first line, removed on purpose', lines.slice(31)],
      ['missing a line from the middle', lines.slice(30).filter((_, i) => i !== 500)],
      ['missing its last line', lines.slice(30, -1)],
    ])('shows exactly the lines it is given when it is %s', (_name, next) => {
      expect(flat(chunkLog(next, log))).toEqual(next);
    });
  });

  it('removes the first line of a log that is not full at once, leaving the others in place', () => {
    const messages = linesFrom(0, 120);
    const before = chunkLog(messages);
    const after = chunkLog(messages.slice(1), before);
    expect(flat(after)).toEqual(messages.slice(1));
    expect(after.chunks.slice(1)).toEqual(before.chunks.slice(1));
    expect(places(after).get(messages[1])).toBe(places(before).get(messages[1]));
  });
});
