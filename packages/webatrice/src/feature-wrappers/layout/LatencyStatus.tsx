import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { server } from '@cockatrice/datatrice';
import { AnchoredPopover } from '@app/components';
import { useAppSelector } from '@app/store';

import LatencyGraph, { LatencySparkline } from './LatencyGraph';
import { CONNECTION_KEYS, useConnectionState, type ConnectionState } from './hooks/useConnectionState';

const DOT: Record<ConnectionState, string> = {
  connected: 'bg-success',
  stale: 'bg-warning',
  disconnected: 'bg-danger',
};

const LINE: Record<ConnectionState, string> = {
  connected: 'text-success',
  stale: 'text-warning',
  disconnected: 'text-danger',
};

export default function LatencyStatus() {
  const { t } = useTranslation();
  const { stats, samplesMs } = useAppSelector(server.Selectors.getLatency);
  const connection = useConnectionState();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const detailsId = useId();

  if (stats.sampleCount === 0) {
    return (
      <span className="flex h-6 items-center" title={t(CONNECTION_KEYS[connection])}>
        <span className={`h-2 w-2 rounded-full ${DOT[connection]}`} aria-hidden />
      </span>
    );
  }

  const details = [
    t('LatencyStatus.summary', { count: stats.sampleCount }),
    t('LatencyStatus.last', { ms: stats.lastMs }),
    t('LatencyStatus.median', { ms: stats.medianMs }),
    t('LatencyStatus.p95', { ms: stats.p95Ms }),
    t('LatencyStatus.max', { ms: stats.maxMs }),
  ].join('\n');

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(!open)}
        className={[
          'flex h-8 items-center gap-1.5 rounded-ui px-1.5 text-[10.5px] tabular-nums text-text-muted',
          'hover:bg-bg-elevated hover:text-text-secondary',
          'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-accent',
        ].join(' ')}
        title={details}
        aria-label={t('LatencyStatus.ping', { ms: stats.lastMs })}
        aria-describedby={detailsId}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className="flex items-center gap-1">
          <span className={`h-2 w-2 rounded-full ${DOT[connection]}`} aria-hidden />
          {t('LatencyStatus.short', { ms: stats.lastMs })}
        </span>
        <LatencySparkline samplesMs={samplesMs} width={40} height={10} className={LINE[connection]} />
      </button>
      <span id={detailsId} className="sr-only">{details}</span>
      {open && (
        <AnchoredPopover
          anchor={buttonRef}
          align="end"
          label={t('LatencyStatus.detailsName')}
          layoutKey={details}
          onClose={() => setOpen(false)}
          className="flex flex-col gap-2 p-2"
        >
          <div className="whitespace-pre-line text-sm select-text">{details}</div>
          <LatencyGraph samplesMs={samplesMs} width={280} height={80} />
        </AnchoredPopover>
      )}
    </>
  );
}
