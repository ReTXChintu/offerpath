import type { Plugin } from '@offerpath/playgrounds';
import type { PluginRunner, RunnerStatus } from '@offerpath/playgrounds/browser';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useLearnClient } from '../../context';

import { useLearnDeps } from './deps';

/**
 * One runner per open plugin, kept while its lessons are open, so moving
 * between steps keeps PostgreSQL (or QuickJS) warm.
 */
export function useRunner(plugin: Plugin | null | undefined): {
  runner: PluginRunner | null;
  status: RunnerStatus;
} {
  const deps = useLearnDeps();
  // Node plugins run in the desktop's helper; the web has none.
  const nodeHost = useLearnClient().playgrounds ?? null;
  const [status, setStatus] = useState<RunnerStatus>({ state: 'idle' });
  const [runner, setRunner] = useState<PluginRunner | null>(null);
  useEffect(() => {
    if (!plugin) return;
    const r = deps.createRunner(plugin, { onStatus: setStatus, nodeHost });
    setRunner(r);
    r?.warm();
    return () => {
      r?.dispose();
      setRunner(null);
    };
  }, [plugin, deps, nodeHost]);
  return { runner, status };
}

const IDLE_AFTER_MS = 2 * 60_000;
const TICK_MS = 5_000;

/**
 * Active time on a page: it counts while the page is visible and the user
 * typed, clicked or scrolled in the last two minutes. `take()` returns the
 * milliseconds since the last take.
 */
export function useActiveTime(): { take: () => number; secondsOpen: () => number } {
  const banked = useRef(0);
  const lastActivity = useRef(Date.now());
  const opened = useRef(Date.now());
  useEffect(() => {
    const touch = () => {
      lastActivity.current = Date.now();
    };
    const events = ['keydown', 'pointerdown', 'wheel'] as const;
    for (const e of events) window.addEventListener(e, touch, { passive: true });
    const timer = window.setInterval(() => {
      const visible = typeof document === 'undefined' || document.visibilityState !== 'hidden';
      if (visible && Date.now() - lastActivity.current < IDLE_AFTER_MS) banked.current += TICK_MS;
    }, TICK_MS);
    return () => {
      for (const e of events) window.removeEventListener(e, touch);
      window.clearInterval(timer);
    };
  }, []);
  const take = useCallback(() => {
    const ms = banked.current;
    banked.current = 0;
    return ms;
  }, []);
  const secondsOpen = useCallback(() => Math.round((Date.now() - opened.current) / 1000), []);
  return useMemo(() => ({ take, secondsOpen }), [take, secondsOpen]);
}

/** How long the keyboard rests before checks run by themselves (as missions do). */
export const CHECK_AFTER_MS = 700;
