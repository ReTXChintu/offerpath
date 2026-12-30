import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

import { useApi } from '../../context';
import { dayPlanKey, START_MY_DAY_PATH, type DayPlanView } from '../../lib/day';

/**
 * The morning notification (the redesign's change 1, user decision): once a
 * day, at the time the user picked, "Your day is ready". One tap brings
 * Offerpath forward on Today with "Start my day" ready. It never starts the
 * day by itself; only the user's press does.
 */
export const MORNING_KEY = 'offerpath.day.morning';
const SHOWN_KEY = 'offerpath.day.morningShown';
export const MORNING_TIMES = ['off', '07:00', '07:30', '08:00', '08:30', '09:00', '10:00'] as const;
export type MorningTime = (typeof MORNING_TIMES)[number];
export const DEFAULT_MORNING: MorningTime = '08:30';
/** After this long past the time, a missed reminder is no longer sent. */
const LATE_MS = 3 * 3_600_000;
/** A focus this soon after the notification counts as its tap. */
const TAP_MS = 2 * 3_600_000;

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode: it may show again.
  }
}

export function readMorningTime(): MorningTime {
  const v = read(MORNING_KEY);
  return (MORNING_TIMES as readonly string[]).includes(v ?? '')
    ? (v as MorningTime)
    : DEFAULT_MORNING;
}

const localDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Whether the morning notification is due now: at or after its time, once a day, not hours late. */
export function morningDue(now: Date, time: MorningTime, lastShownDay: string | null): boolean {
  if (time === 'off' || lastShownDay === localDay(now)) return false;
  const [h, m] = time.split(':').map(Number);
  const at = new Date(now);
  at.setHours(h!, m!, 0, 0);
  const late = now.getTime() - at.getTime();
  return late >= 0 && late <= LATE_MS;
}

/** The notification's words, from today's plan. */
export function morningMessage(view: DayPlanView | undefined): { title: string; body: string } {
  const plan = view?.plan;
  if (!plan || plan.steps.length === 0) {
    return { title: 'Your day is ready', body: 'Open Offerpath to see today’s plan.' };
  }
  return {
    title: `Your day is ready · ${plan.minutes} min`,
    body: `${[plan.heading, plan.note?.replace(/\.$/, '')].filter(Boolean).join('. ')}. Open Offerpath and press Start my day.`,
  };
}

/** The time picker's value and setter (Today's plan card). */
export function useMorningTime(): [MorningTime, (t: MorningTime) => void] {
  const [time, setTime] = useState<MorningTime>(readMorningTime);
  const set = useCallback((t: MorningTime) => {
    write(MORNING_KEY, t);
    setTime(t);
  }, []);
  return [time, set];
}

/**
 * Sends the morning notification while the app is open (the desktop
 * passes its system notification). When the window comes forward soon
 * after (the tap), `open` goes to Today with Start my day in view.
 */
export function useMorningReminder({
  enabled,
  notify,
  open,
}: {
  enabled: boolean;
  notify: (title: string, body: string) => void;
  open: (path: string) => void;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    let sentAt = 0;
    const tick = async () => {
      const now = new Date();
      if (!morningDue(now, readMorningTime(), read(SHOWN_KEY))) return;
      write(SHOWN_KEY, localDay(now));
      const view = await queryClient
        .fetchQuery({
          queryKey: dayPlanKey,
          queryFn: () => api<DayPlanView>('/today/plan'),
          staleTime: 60_000,
        })
        .catch(() => undefined);
      const { title, body } = morningMessage(view);
      notify(title, body);
      sentAt = Date.now();
    };
    const onFocus = () => {
      if (sentAt && Date.now() - sentAt <= TAP_MS) {
        sentAt = 0;
        open(START_MY_DAY_PATH);
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 60_000);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [enabled, notify, open, api, queryClient]);
}
