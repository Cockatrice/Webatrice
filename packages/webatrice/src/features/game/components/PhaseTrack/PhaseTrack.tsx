import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  RotateCcw,
  Sun,
  LockKeyhole,
  BookOpen,
  Circle,
  CircleDot,
  Swords,
  Sword,
  Shield,
  Zap,
  Flag,
  Moon,
  type LucideIcon,
} from 'lucide-react';

import { Phase } from '@cockatrice/datatrice';
import { cx, phaseLabel } from '@app/utils';

import { useHorizontalWheelScroll } from '../../hooks/useHorizontalWheelScroll';
import { useGameId } from '../ui/GameIdContext';

import { GAME_FOCUS_RING } from '../ui/focusRing';
import { usePhaseBar } from './usePhaseBar';

interface PhaseEntry {
  phase: Phase;
  icon: LucideIcon;
  groupStart?: boolean;
  builtIn?: 'untapAll' | 'drawCard';
}

const PHASE_ENTRIES: ReadonlyArray<PhaseEntry> = [
  { phase: Phase.Untap, icon: RotateCcw, builtIn: 'untapAll' },
  { phase: Phase.Upkeep, icon: Sun },
  { phase: Phase.Draw, icon: BookOpen, builtIn: 'drawCard' },
  { phase: Phase.FirstMain, icon: Circle, groupStart: true },
  { phase: Phase.BeginCombat, icon: Swords, groupStart: true },
  { phase: Phase.DeclareAttackers, icon: Sword },
  { phase: Phase.DeclareBlockers, icon: Shield },
  { phase: Phase.CombatDamage, icon: Zap },
  { phase: Phase.EndCombat, icon: Flag },
  { phase: Phase.SecondMain, icon: CircleDot, groupStart: true },
  { phase: Phase.EndCleanup, icon: Moon, groupStart: true },
];

function usePhaseTrackFit(language: string) {
  const trackRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const track = trackRef.current;
    const row = track?.parentElement;
    if (!track || !row || typeof ResizeObserver === 'undefined') {
      return;
    }

    // The player name, stack and sidebar can all change the space available.
    // Measure with labels restored so the row can expand again, too.
    const fit = () => {
      track.removeAttribute('data-compact');
      // Size the narrow heading for this locale, not just the current step.
      // The buttons must stay under the pointer when the phase changes.
      const labels = track.querySelectorAll<HTMLElement>('.phase-label');
      const widest = Math.max(0, ...Array.from(labels, (label) => label.offsetWidth));
      track.toggleAttribute('data-compact', track.scrollWidth > track.clientWidth);
      row.style.setProperty('--phase-label-width', `${widest}px`);
    };
    fit();
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    observer.observe(row);
    for (const child of row.children) {
      observer.observe(child);
    }
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      row.style.removeProperty('--phase-label-width');
    };
  }, [language]);
  return trackRef;
}

export default function PhaseTrack() {
  const { t, i18n } = useTranslation();
  const trackRef = usePhaseTrackFit(i18n.language);
  useHorizontalWheelScroll(trackRef);
  const gameId = useGameId();
  const {
    activePhase,
    canAdvancePhase,
    handlePhaseClick,
    handleUntapAll,
    handleDrawOne,
  } = usePhaseBar(gameId);

  const [endStepFlashSeq, setEndStepFlashSeq] = useState(0);
  const previousPhaseRef = useRef<Phase | undefined>(undefined);
  useEffect(() => {
    const previous = previousPhaseRef.current;
    previousPhaseRef.current = activePhase;
    if (previous !== undefined
      && previous !== Phase.EndCleanup
      && activePhase === Phase.EndCleanup) {
      setEndStepFlashSeq((n) => n + 1);
    }
  }, [activePhase]);

  const entries = PHASE_ENTRIES.map((entry) => ({
    ...entry,
    label: phaseLabel(t, entry.phase, 'short'),
    title: phaseLabel(t, entry.phase, 'title'),
  }));

  return (
    <nav
      ref={trackRef}
      data-testid="phase-bar"
      aria-label={t('PhaseTrack.label')}
      className={cx(
        'phase-track flex min-w-0 items-center overflow-x-auto',
        'board-motion transition-colors',
      )}
    >
      {entries.map(({ phase, icon: Icon, groupStart, builtIn, label, title }, index) => {
        const isActive = phase === activePhase;
        const isPast = activePhase !== undefined && phase < activePhase;
        const isEndStep = phase === Phase.EndCleanup;
        return (
          <button
            key={isEndStep ? `endstep-${endStepFlashSeq}` : `phase-${phase}`}
            type="button"
            data-phase={phase}
            aria-label={label}
            aria-current={isActive ? 'step' : undefined}
            aria-disabled={!canAdvancePhase || undefined}
            onClick={() => {
              if (!canAdvancePhase) {
                return;
              }
              const wasAlreadyActive = phase === activePhase;
              handlePhaseClick(phase);
              if (builtIn === 'untapAll') {
                handleUntapAll();
              }
              if (builtIn === 'drawCard' && wasAlreadyActive) {
                handleDrawOne();
              }
            }}
            onDoubleClick={canAdvancePhase && builtIn === 'untapAll' ? handleUntapAll : undefined}
            title={canAdvancePhase ? title : [label, t('PhaseTrack.activePlayerOnly')].join('\n')}
            className={cx(
              'flex h-8 focus-visible:z-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap px-1.5 text-[11.5px] font-medium',
              'board-motion transition-colors',
              GAME_FOCUS_RING,
              groupStart && 'phase-group-start',
              (groupStart || index === 0) && 'rounded-l-md',
              (entries[index + 1]?.groupStart || isEndStep) && 'rounded-r-md',
              isActive ? 'bg-text-primary text-bg-surface rounded-ui-sm' : 'bg-bg-sunken',
              !isActive && (isPast || !canAdvancePhase ? 'text-text-muted' : 'text-text-secondary'),
              canAdvancePhase ? 'cursor-pointer' : 'cursor-not-allowed',
              !isActive && canAdvancePhase && 'hover:bg-bg-elevated',
              isEndStep && endStepFlashSeq > 0 && 'phase-endstep-flash',
            )}
          >
            <span className="phase-icon">
              <Icon size={16} aria-hidden />
              {isActive && <span className="phase-pointer" aria-hidden />}
            </span>
            <span className="phase-label">{label}</span>
          </button>
        );
      })}
      <span className={cx('phase-lock text-text-muted', canAdvancePhase && 'invisible')} title={t('PhaseTrack.activePlayerOnly')}>
        <LockKeyhole size={15} aria-hidden />
      </span>
    </nav>
  );
}
