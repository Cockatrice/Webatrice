import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronsLeft, ChevronsRight, FastForward, Pause, Play, Settings2, StepBack, StepForward } from 'lucide-react';

import { AnchoredPopover, CheckboxField, IconButton, TextInput } from '@app/components';
import { BIG_SKIP_MS, SMALL_SKIP_MS } from '@app/services';

import ReplayTimeline from './ReplayTimeline';
import { formatReplayTime } from '@app/utils';
import type { ReplayPlayback } from './useReplayPlayback';

import './ReplayControls.css';

const MIN_FAST_FORWARD_SPEED = 1;
const MAX_FAST_FORWARD_SPEED = 99.9;

export interface ReplayControlsProps {
  playback: ReplayPlayback;
}

function ReplayControls({ playback }: ReplayControlsProps) {
  const { t } = useTranslation();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsRef = useRef<HTMLButtonElement>(null);
  const { state, timeline, fastForward, fastForwardSpeed } = playback;
  const [speedDraft, setSpeedDraft] = useState<string | null>(null);

  const editSpeed = (draft: string) => {
    setSpeedDraft(draft);
    const value = Number(draft);
    if (draft.trim() !== '' && value >= MIN_FAST_FORWARD_SPEED && value <= MAX_FAST_FORWARD_SPEED) {
      playback.setFastForwardSpeed(Math.round(value * 10) / 10);
    }
  };

  const commitSpeed = () => {
    if (speedDraft == null) {
      return;
    }
    const value = Number(speedDraft);
    if (Number.isFinite(value)) {
      const clamped = Math.min(MAX_FAST_FORWARD_SPEED, Math.max(MIN_FAST_FORWARD_SPEED, Math.round(value * 10) / 10));
      playback.setFastForwardSpeed(clamped);
    }
    setSpeedDraft(null);
  };

  const closeSettings = () => {
    commitSpeed();
    setSettingsOpen(false);
  };

  return (
    <div
      className="replay-controls"
      data-testid="replay-controls"
      onKeyDown={(event) => {
        // Space presses the focused button or checkbox, even if a player has bound it to a replay shortcut.
        if (event.key === ' ' && event.target instanceof Element && event.target.matches('button, input')) {
          event.stopPropagation();
        }
      }}
    >
      <IconButton
        size="sm"
        label={t('GameReplay.controls.skipBackwardBig')}
        onClick={() => playback.skipBy(-BIG_SKIP_MS)}
      >
        <ChevronsLeft size={18} />
      </IconButton>
      <IconButton
        size="sm"
        label={t('GameReplay.controls.skipBackward')}
        onClick={() => playback.skipBy(-SMALL_SKIP_MS)}
      >
        <StepBack size={18} />
      </IconButton>
      <IconButton
        size="sm"
        label={state.playing ? t('GameReplay.controls.pause') : t('GameReplay.controls.play')}
        active={state.playing}
        onClick={playback.togglePlay}
      >
        {state.playing ? <Pause size={20} /> : <Play size={20} />}
      </IconButton>
      <IconButton
        size="sm"
        label={t('GameReplay.controls.skipForward')}
        onClick={() => playback.skipBy(SMALL_SKIP_MS)}
      >
        <StepForward size={18} />
      </IconButton>
      <IconButton
        size="sm"
        label={t('GameReplay.controls.skipForwardBig')}
        onClick={() => playback.skipBy(BIG_SKIP_MS)}
      >
        <ChevronsRight size={18} />
      </IconButton>

      <ReplayTimeline
        timeline={timeline}
        currentTime={state.currentTime}
        maxTime={state.maxTime}
        onSeek={playback.seek}
      />

      <span className="replay-controls__time" data-testid="replay-time">
        {formatReplayTime(state.currentTime)} / {formatReplayTime(state.maxTime)}
      </span>

      <IconButton
        size="sm"
        label={t('GameReplay.controls.fastForward', { speed: fastForwardSpeed })}
        active={fastForward}
        onClick={playback.toggleFastForward}
      >
        <FastForward size={18} />
      </IconButton>
      <IconButton
        size="sm"
        label={t('GameReplay.controls.settings')}
        ref={settingsRef}
        aria-haspopup="dialog"
        aria-expanded={settingsOpen}
        onClick={() => (settingsOpen ? closeSettings() : setSettingsOpen(true))}
      >
        <Settings2 size={18} />
      </IconButton>

      {settingsOpen && (
        <AnchoredPopover
          anchor={settingsRef}
          align="end"
          label={t('GameReplay.controls.settings')}
          onClose={closeSettings}
          className="flex w-64 flex-col gap-3 p-3"
        >
          <div className="flex items-end gap-2">
            <TextInput
              icon={null}
              wrapperClassName="flex-1"
              type="number"
              label={t('GameReplay.settings.fastForwardSpeed')}
              min={MIN_FAST_FORWARD_SPEED}
              max={MAX_FAST_FORWARD_SPEED}
              step={0.1}
              value={speedDraft ?? String(fastForwardSpeed)}
              onChange={(event) => editSpeed(event.target.value)}
              onBlur={commitSpeed}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  commitSpeed();
                }
              }}
            />
            <span aria-hidden className="leading-9">×</span>
          </div>
          <CheckboxField
            value={state.skipEmptySections}
            onChange={(event) => playback.setSkipEmptySections(event.target.checked)}
            label={t('GameReplay.settings.skipEmptySections')}
          />
        </AnchoredPopover>
      )}
    </div>
  );
}

export default ReplayControls;
