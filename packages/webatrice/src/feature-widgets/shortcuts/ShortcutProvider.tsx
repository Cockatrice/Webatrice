import { ReactNode, useCallback, useEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';

import { isModalOpen } from '@app/hooks';
import { shortcuts, useAppSelector } from '@app/store';
import { ShortcutRegistration, ShortcutScope } from './types';
import { firesInTextInputsFor, getDefaultFor } from './defaults';
import { matchesEvent } from './shortcutSequence';
import { ShortcutContext, ShortcutContextValue } from './shortcutContext';
import { isTabNavigationKey, keepsTabNavigation } from './focusGuards';
import { useSequenceCapture } from './useSequenceCapture';
import { useShortcutsHydration } from './useShortcutsHydration';
import { useShortcutsPersistence } from './useShortcutsPersistence';

interface ShortcutProviderProps {
  children: ReactNode;
}

function computeRouteScope(pathname: string): ShortcutScope | null {
  if (pathname.startsWith('/game/')) {
    return ShortcutScope.GAME;
  }
  if (pathname === '/decks' || pathname.startsWith('/deck')) {
    return ShortcutScope.DECK_EDITOR;
  }
  if (pathname.startsWith('/room/')) {
    return ShortcutScope.ROOM;
  }
  if (pathname === '/replays' || pathname.startsWith('/replay/')) {
    return ShortcutScope.REPLAYS;
  }
  return null;
}

function isTextInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  return target.isContentEditable;
}

export function ShortcutProvider({ children }: ShortcutProviderProps) {
  useShortcutsHydration();
  useShortcutsPersistence();
  useSequenceCapture();

  const location = useLocation();
  const overrides = useAppSelector(shortcuts.Selectors.getOverrides);

  const registry = useRef<Map<string, ShortcutRegistration[]>>(new Map());

  const overridesRef = useRef(overrides);
  overridesRef.current = overrides;
  const pathnameRef = useRef(location.pathname);
  pathnameRef.current = location.pathname;

  const register = useCallback((reg: ShortcutRegistration) => {
    const list = registry.current.get(reg.actionId) ?? [];
    list.push(reg);
    registry.current.set(reg.actionId, list);
    return () => {
      const cur = registry.current.get(reg.actionId);
      if (!cur) {
        return;
      }
      const idx = cur.lastIndexOf(reg);
      if (idx >= 0) {
        cur.splice(idx, 1);
      }
      if (cur.length === 0) {
        registry.current.delete(reg.actionId);
      }
    };
  }, []);

  const contextValue = useMemo<ShortcutContextValue>(
    () => ({ register }),
    [register],
  );

  useEffect(() => {
    const sequencesFor = (actionId: string): string[] =>
      overridesRef.current[actionId] ?? getDefaultFor(actionId)?.sequences ?? [];

    const tryFire = (regs: ShortcutRegistration[], event: KeyboardEvent): boolean => {
      for (let i = regs.length - 1; i >= 0; i--) {
        const reg = regs[i];
        if (isTextInputTarget(event.target) && !firesInTextInputsFor(reg.actionId)) {
          continue;
        }
        for (const seq of sequencesFor(reg.actionId)) {
          if (matchesEvent(seq, event)) {
            if (reg.preventDefault !== false) {
              event.preventDefault();
            }
            reg.handler(event);
            return true;
          }
        }
      }
      return false;
    };

    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented) {
        return;
      }

      if (isTabNavigationKey(event) && keepsTabNavigation(event.target)) {
        return;
      }

      const activeRoute = isModalOpen() ? null : computeRouteScope(pathnameRef.current);

      const candidates: ShortcutRegistration[] = [];
      for (const list of registry.current.values()) {
        for (const reg of list) {
          if (reg.scope === ShortcutScope.GLOBAL || reg.scope === activeRoute) {
            candidates.push(reg);
          }
        }
      }
      tryFire(candidates, event);
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  return <ShortcutContext.Provider value={contextValue}>{children}</ShortcutContext.Provider>;
}
