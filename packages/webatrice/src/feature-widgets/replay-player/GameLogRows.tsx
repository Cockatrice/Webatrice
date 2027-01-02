import { memo, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { classifyLogTone, games, type GameMessage, type LogSegment, type LogTone, type PlayerEntry } from '@cockatrice/datatrice';
import { renderGameLinks } from '@app/components';

import { formatLogDescriptor } from './formatLogDescriptor';
import { chunkLog, type LogChunk } from './logChunks';
import { logRowKey } from './logRowKey';

const TONE_CLASS: Record<LogTone, string> = {
  turn: 'bg-accent-soft text-accent font-semibold',
  phase: 'text-text-primary font-medium',
  system: 'text-text-secondary italic',
  action: 'text-text-primary',
};

const SEGMENT_CLASS: Record<LogSegment['kind'], string> = {
  plain: '',
  player: 'font-semibold',
  card: 'text-text-link hover:text-accent-hover cursor-pointer underline decoration-dotted underline-offset-2 hover:decoration-solid',
  number: 'font-semibold text-info tabular-nums',
};

const ROW_CLASS = 'mx-1.5 rounded-ui-sm px-1.5 py-1 leading-snug wrap-anywhere';
const STAMP_CLASS = 'mr-1.5 whitespace-nowrap text-[11px] font-normal not-italic tabular-nums text-text-muted';

export function formatElapsedSeconds(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function stripeClass(index: number): string {
  return index % 2 === 0 ? 'bg-transparent' : 'bg-text-primary/5';
}

function formatWallClock(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export interface GameLogRowsProps {
  messages: readonly GameMessage[];
  players: Record<number, PlayerEntry> | undefined;
  stampGameTime: boolean;
  onCardHover?: (card: { name: string } | null) => void;
  onCardBigPreview?: (card: { name: string }, open: boolean) => void;
  renderSender?: (senderName: string) => ReactNode;
}

interface GameLogRowContentProps {
  message: GameMessage;
  senderName: string | undefined;
  stampGameTime: boolean;
  onCardHover?: (card: { name: string } | null) => void;
  onCardBigPreview?: (card: { name: string }, open: boolean) => void;
  renderSender?: (senderName: string) => ReactNode;
}

const GameLogRowContent = memo(function GameLogRowContent({
  message: m,
  senderName,
  stampGameTime,
  onCardHover,
  onCardBigPreview,
  renderSender,
}: GameLogRowContentProps) {
  const { t } = useTranslation();
  const name = senderName || t('GameLog.player.number', { id: m.playerId });
  const stamp = stampGameTime && m.gameSeconds !== undefined
    ? `[${formatElapsedSeconds(m.gameSeconds)}]`
    : m.timeReceived
      ? `[${formatWallClock(m.timeReceived)}]`
      : null;

  if (m.kind === 'event') {
    const formatted = m.descriptor ? formatLogDescriptor(m.descriptor, t) : { text: m.message, segments: m.segments };
    return (
      <>
        {stamp && <span className={STAMP_CLASS}>{stamp}</span>}
        {formatted.segments && formatted.segments.length > 0
          ? formatted.segments.map((seg, si) => (
            seg.kind === 'card' ? (
              <span
                key={si}
                className={SEGMENT_CLASS.card}
                onMouseEnter={() => onCardHover?.({ name: seg.text })}
                onMouseLeave={() => onCardHover?.(null)}
                onMouseDown={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    onCardBigPreview?.({ name: seg.text }, true);
                  }
                }}
                onMouseUp={(e) => {
                  if (e.button === 1) {
                    onCardBigPreview?.({ name: seg.text }, false);
                  }
                }}
              >
                {seg.text}
              </span>
            ) : (
              <span key={si} className={SEGMENT_CLASS[seg.kind]}>{seg.text}</span>
            )
          ))
          : formatted.text}
      </>
    );
  }

  return (
    <>
      {stamp && <span className={STAMP_CLASS}>{stamp}</span>}
      <span className="font-semibold text-accent">
        {senderName && renderSender ? renderSender(senderName) : name}:
      </span>{' '}
      <span>{renderGameLinks(m.message)}</span>
    </>
  );
});

interface GameLogChunkProps extends Omit<GameLogRowsProps, 'messages' | 'players'> {
  chunk: LogChunk;
  names: ReadonlyMap<number, string>;
}

// Adds no element of its own: WebKit would hold a reader's place by the chunk and lose the line when the log rewraps.
const GameLogChunk = memo(function GameLogChunk({
  chunk,
  names,
  stampGameTime,
  onCardHover,
  onCardBigPreview,
  renderSender,
}: GameLogChunkProps) {
  return (
    <>
      {chunk.messages.map((m, i) => {
        const senderName = m.senderName ?? names.get(m.playerId);
        const stripe = stripeClass(chunk.start + i);
        const content = (
          <GameLogRowContent
            message={m}
            senderName={senderName}
            stampGameTime={stampGameTime}
            onCardHover={onCardHover}
            onCardBigPreview={onCardBigPreview}
            renderSender={renderSender}
          />
        );
        if (m.kind === 'event') {
          const tone = m.descriptor ? games.logTone(m.descriptor.kind) : classifyLogTone(m.message);
          return (
            <div
              key={logRowKey(m)}
              data-tone={tone}
              data-log-kind={m.descriptor?.kind}
              className={[ROW_CLASS, TONE_CLASS[tone], tone === 'turn' ? '' : stripe].join(' ')}
            >
              {content}
            </div>
          );
        }
        return (
          <div key={logRowKey(m)} className={[ROW_CLASS, 'text-text-primary', stripe].join(' ')}>
            {content}
          </div>
        );
      })}
    </>
  );
});

// The players object changes with every card, life or counter update. Rows need only the names.
function usePlayerNames(players: GameLogRowsProps['players']): ReadonlyMap<number, string> {
  const key = JSON.stringify(Object.entries(players ?? {}).flatMap(([id, player]) => {
    const name = player.properties.userInfo?.name;
    return name === undefined ? [] : [[Number(id), name]];
  }));
  return useMemo(() => new Map<number, string>(JSON.parse(key)), [key]);
}

export const GameLogRows = memo(function GameLogRows({ messages, players, ...rowProps }: GameLogRowsProps) {
  const names = usePlayerNames(players);
  const [previous, setPrevious] = useState(() => chunkLog(messages));
  let log = previous;
  if (previous.messages !== messages) {
    log = chunkLog(messages, previous);
    setPrevious(log);
  }
  return (
    <>
      {log.chunks.map((chunk) => <GameLogChunk key={chunk.index} chunk={chunk} names={names} {...rowProps} />)}
    </>
  );
});
