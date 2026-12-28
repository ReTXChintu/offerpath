import { Badge, Button, Dialog, Icon } from '@offerpath/ui';
import { useEffect, useMemo, useState } from 'react';

import { learnPaths, useLearnNavigate } from '../../context';
import {
  dayKey,
  isInterview,
  isOver,
  useCalendarReminders,
  type CalendarItem,
} from '../../lib/calendar';
import { countdown } from '../../lib/when';

const DISMISSED_KEY = 'offerpath.calendar.comingUp.dismissed';
const NOTIFIED_KEY = 'offerpath.calendar.notified';
const HOUR = 3_600_000;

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
    // Private mode: the reminder just shows again next time.
  }
}

/** Notifications already sent, so each goes out once. */
function notified(): Set<string> {
  try {
    return new Set(JSON.parse(read(NOTIFIED_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

function remember(ids: Set<string>) {
  // Only the newest matter; old interviews drop off.
  write(NOTIFIED_KEY, JSON.stringify([...ids].slice(-200)));
}

/**
 * Which interview notifications are due now: one when an interview is
 * within a day, one about an hour before. Each id goes out once.
 */
export function dueNotifications(
  items: CalendarItem[],
  sent: Set<string>,
  now: number,
): { key: string; item: CalendarItem; soon: boolean }[] {
  const due: { key: string; item: CalendarItem; soon: boolean }[] = [];
  for (const item of items.filter(isInterview)) {
    const left = new Date(item.startsAt).getTime() - now;
    if (left <= 0) continue;
    if (left <= 65 * 60_000 && !sent.has(`${item.id}:hour`)) {
      due.push({ key: `${item.id}:hour`, item, soon: true });
    } else if (left <= 24 * HOUR && !sent.has(`${item.id}:day`) && !sent.has(`${item.id}:hour`)) {
      due.push({ key: `${item.id}:day`, item, soon: false });
    }
  }
  return due;
}

function whenText(item: CalendarItem): string {
  if (item.allDay) {
    return new Date(item.startsAt).toLocaleDateString(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
  }
  return new Date(item.startsAt).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * "Coming up": shown once a day when Offerpath opens (and again the next
 * day if it stays open) with interviews in the next three days first, then
 * today's events; what is over is never shown. On the desktop, `notify` also sends a system notification
 * for an interview within a day, and again about an hour before it.
 */
export function ComingUp({
  enabled = true,
  notify,
}: {
  enabled?: boolean;
  notify?: (title: string, body: string) => void;
}) {
  const navigate = useLearnNavigate();
  const reminders = useCalendarReminders(enabled);
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const today = dayKey(new Date(now));
  // The list can be minutes old (or the app was asleep), so what ended since goes.
  const all = reminders.data?.items;
  const items = useMemo(() => (all ?? []).filter((i) => !isOver(i, now)), [all, now]);

  // A new day while the app stays open shows the reminder again.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (items.length > 0 && read(DISMISSED_KEY) !== today) setOpen(true);
  }, [items.length, today]);

  useEffect(() => {
    if (!notify || items.length === 0) return;
    const check = () => {
      const sent = notified();
      const due = dueNotifications(items, sent, Date.now());
      for (const { key, item, soon } of due) {
        notify(
          soon ? `Interview in about an hour` : `Interview ${countdown(item.startsAt)}`,
          `${item.title}, ${whenText(item)}`,
        );
        sent.add(key);
      }
      if (due.length > 0) remember(sent);
    };
    check();
    const timer = window.setInterval(check, 60_000);
    return () => window.clearInterval(timer);
  }, [items, notify]);

  const dismiss = () => {
    write(DISMISSED_KEY, today);
    setOpen(false);
  };

  if (!open || items.length === 0) return null;
  return (
    <Dialog
      open
      onOpenChange={(o) => (o ? null : dismiss())}
      title="Coming up"
      description="Interviews in the next three days, then the rest of today."
      size="md"
      footer={
        <>
          <Button
            onClick={() => {
              dismiss();
              navigate(learnPaths.calendar);
            }}
            icon="calendar"
          >
            Open the calendar
          </Button>
          <Button variant="primary" onClick={dismiss}>
            Got it
          </Button>
        </>
      }
    >
      <ul className="col g2 coming-up" aria-label="Coming up">
        {items.map((item) => (
          <li key={item.id} className="row items-center g3">
            <Icon name={isInterview(item) ? 'briefcase' : 'calendar'} size={16} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="truncate">{item.title}</div>
              <div className="t-caption">{whenText(item)}</div>
            </div>
            {isInterview(item) ? (
              <Badge variant="success" size="sm">
                {countdown(item.startsAt)}
              </Badge>
            ) : null}
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
