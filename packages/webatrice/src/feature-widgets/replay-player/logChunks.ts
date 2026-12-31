import type { GameMessage } from '@cockatrice/datatrice';

export const LOG_CHUNK_SIZE = 50;
/** Datatrice's MAX_GAME_MESSAGES, which it doesn't export. ChatLog.spec.tsx checks that they agree. */
export const FULL_LOG_SIZE = 1000;

export interface LogChunk {
  index: number;
  /** Position of the first line, counting lines the full log has since dropped. */
  start: number;
  messages: readonly GameMessage[];
}

export interface ChunkedLog {
  messages: readonly GameMessage[];
  /** Position of the first of `messages`. The first chunk can begin before it. */
  start: number;
  chunks: readonly LogChunk[];
}

function startAfter(previous: ChunkedLog, messages: readonly GameMessage[]): number {
  const dropped = messages.length > 0 ? previous.messages.indexOf(messages[0]) : -1;
  if (dropped === 0) {
    return previous.start;
  }
  const lastKept = previous.messages.length - dropped - 1;
  return dropped > 0 && messages[lastKept] === previous.messages[previous.messages.length - 1] ? previous.start + dropped : 0;
}

/**
 * Splits the log into chunks whose lines keep their position when the full log drops its oldest ones.
 * A chunk whose lines are unchanged is returned as the same object, so a new line redraws only the last chunk.
 *
 * Taking away the top line moves all the others, which the browser pays for on every row. So lines that a full log
 * has dropped for new ones stay until their whole chunk has gone. Lines that leave in any other way go at once, with one
 * exception: taking the oldest line out of a full log in the same update that adds one looks just like dropping it.
 * Nothing does that today. A feature that hides lines on purpose must say so, for example by listing them.
 */
export function chunkLog(messages: readonly GameMessage[], previous?: ChunkedLog): ChunkedLog {
  const start = previous ? startAfter(previous, messages) : 0;
  const full = messages.length >= FULL_LOG_SIZE;
  const known = new Map(previous?.chunks.map((chunk) => [chunk.index, chunk]));
  const chunks: LogChunk[] = [];
  for (let offset = 0; offset < messages.length;) {
    const position = start + offset;
    const index = Math.floor(position / LOG_CHUNK_SIZE);
    const current = messages.slice(offset, (index + 1) * LOG_CHUNK_SIZE - start);
    const before = known.get(index);
    const dropped = full && offset === 0 && before ? before.messages.slice(0, Math.max(0, position - before.start)) : [];
    const lines = [...dropped, ...current];
    const unchanged = before?.start === position - dropped.length && before.messages.length === lines.length
      && before.messages.every((message, i) => message === lines[i]);
    chunks.push(unchanged ? before : { index, start: position - dropped.length, messages: lines });
    offset += current.length;
  }
  return { messages, start, chunks };
}
