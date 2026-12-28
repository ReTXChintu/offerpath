import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApi } from '../context';

/**
 * The calendar (docs/calendar.md): the user's Google Calendar, interviews
 * recorded on their applications, interview preps and their own events, as
 * the API merges them.
 */

export type CalendarSource = 'GOOGLE' | 'INTERVIEW' | 'PREP' | 'EVENT';
export type CalendarEventKind = 'EVENT' | 'REMINDER' | 'FOLLOW_UP';

export interface CalendarItem {
  id: string;
  source: CalendarSource;
  title: string;
  startsAt: string;
  endsAt: string | null;
  allDay: boolean;
  location: string | null;
  notes: string | null;
  kind: CalendarEventKind | null;
  remindMinutesBefore: number | null;
  company: string | null;
  role: string | null;
  round: string | null;
  mode: string | null;
  contact: string | null;
  applicationId: string | null;
  prepId: string | null;
  eventId: string | null;
  /** An interview or prep that is also in Google Calendar (shown once). */
  inGoogle?: boolean;
}

export interface CalendarView {
  items: CalendarItem[];
  google: { linked: boolean; error: string | null };
}

export interface GoogleLinkView {
  linked: boolean;
  lastFetchedAt: string | null;
  lastError: string | null;
  available: boolean;
}

export interface CalendarEventInput {
  title: string;
  startsAt: string;
  endsAt?: string | null;
  allDay?: boolean;
  notes?: string | null;
  remindMinutesBefore?: number | null;
  kind?: CalendarEventKind;
}

export const calendarKeys = {
  all: ['calendar'] as const,
  range: (from: string, to: string) => ['calendar', 'events', from, to] as const,
  google: ['calendar', 'google'] as const,
  reminders: ['calendar', 'reminders'] as const,
};

export function useCalendarEvents(from: Date, to: Date): UseQueryResult<CalendarView> {
  const api = useApi();
  const f = from.toISOString();
  const t = to.toISOString();
  return useQuery({
    queryKey: calendarKeys.range(f, t),
    queryFn: () =>
      api<CalendarView>(
        `/calendar/events?from=${encodeURIComponent(f)}&to=${encodeURIComponent(t)}`,
      ),
    placeholderData: (previous) => previous,
  });
}

export function useGoogleCalendarLink(): UseQueryResult<GoogleLinkView> {
  const api = useApi();
  return useQuery({
    queryKey: calendarKeys.google,
    queryFn: () => api<GoogleLinkView>('/calendar/google'),
  });
}

/** Interviews in the next three days first, then today. */
export function useCalendarReminders(enabled = true): UseQueryResult<CalendarView> {
  const api = useApi();
  return useQuery({
    queryKey: calendarKeys.reminders,
    queryFn: () =>
      api<CalendarView>(`/calendar/reminders?tzOffset=${new Date().getTimezoneOffset()}`),
    enabled,
    refetchInterval: 10 * 60_000,
  });
}

function useInvalidateCalendar() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: calendarKeys.all });
}

export function useLinkGoogleCalendar() {
  const api = useApi();
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: (icsUrl: string) =>
      api<GoogleLinkView>('/calendar/google', { method: 'PUT', body: { icsUrl } }),
    onSuccess: invalidate,
  });
}

export function useUnlinkGoogleCalendar() {
  const api = useApi();
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: () => api<GoogleLinkView>('/calendar/google', { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function useSaveCalendarEvent() {
  const api = useApi();
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string | null; input: CalendarEventInput }) =>
      id
        ? api<CalendarItem>(`/calendar/events/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            body: input,
          })
        : api<CalendarItem>('/calendar/events', { method: 'POST', body: input }),
    onSuccess: invalidate,
  });
}

export function useDeleteCalendarEvent() {
  const api = useApi();
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: (id: string) =>
      api<void>(`/calendar/events/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

// --- Pure helpers ---------------------------------------------------------------

const HOUR = 3_600_000;

/** Google's "20261224T050000Z" form, or "20261224" for an all-day date. */
function googleTime(date: Date, allDay: boolean): string {
  const iso = date.toISOString();
  return allDay
    ? iso.slice(0, 10).replace(/-/g, '')
    : iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/**
 * A link that opens Google Calendar's "new event" page filled in with this
 * item, for interviews and own events. Google's own events need none.
 */
export function googleCalendarUrl(item: CalendarItem): string {
  const start = new Date(item.startsAt);
  const end = item.endsAt
    ? new Date(item.endsAt)
    : new Date(start.getTime() + (item.allDay ? 24 * HOUR : HOUR));
  const details = [
    item.role && item.company ? `${item.role} at ${item.company}` : null,
    item.round ? `Round: ${item.round}` : null,
    item.mode ? `Mode: ${item.mode.toLowerCase()}` : null,
    item.contact ? `Contact: ${item.contact}` : null,
    item.notes,
    'Added from Offerpath',
  ]
    .filter(Boolean)
    .join('\n');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: item.title,
    dates: `${googleTime(start, item.allDay)}/${googleTime(end, item.allDay)}`,
    details,
  });
  if (item.location) params.set('location', item.location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Whether a timed item has ended (no end: once it has started). An all-day
 * item lasts its whole day, which the API decides.
 */
export function isOver(item: CalendarItem, now: number): boolean {
  return !item.allDay && Date.parse(item.endsAt ?? item.startsAt) < now;
}

/** Interviews and preps first: what the reminders put on top. */
export function isInterview(item: CalendarItem): boolean {
  return item.source === 'INTERVIEW' || item.source === 'PREP';
}

/** Local midnight of a day. */
export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

/** Monday of the week that holds `d`. */
export function startOfWeek(d: Date): Date {
  const day = startOfDay(d);
  return addDays(day, -((day.getDay() + 6) % 7));
}

/** The six weeks (42 days, Monday first) a month view shows for the month of `d`. */
export function monthGrid(d: Date): Date[] {
  const first = startOfWeek(new Date(d.getFullYear(), d.getMonth(), 1));
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

/** Local `YYYY-MM-DD` of a day, the key items are grouped by. */
export function dayKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * The local day an item falls on. All-day items are dates (midnight UTC),
 * so they keep their date in every time zone.
 */
export function itemDayKey(item: CalendarItem): string {
  return item.allDay ? item.startsAt.slice(0, 10) : dayKey(new Date(item.startsAt));
}

/** Items grouped by `dayKey`, each day's items in time order. */
export function groupByDay(items: CalendarItem[]): Map<string, CalendarItem[]> {
  const days = new Map<string, CalendarItem[]>();
  for (const item of [...items].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
    const key = itemDayKey(item);
    days.set(key, [...(days.get(key) ?? []), item]);
  }
  return days;
}

// -- The week's time grid (the redesign's Calendar) ---------------------------

/** One timed item placed in a day column: minutes from the grid's top, and its lane. */
export interface PlacedItem {
  item: CalendarItem;
  /** Minutes from the grid's first hour. */
  top: number;
  /** Minutes long (at least 30, so a short item can still be read). */
  height: number;
  /** Side-by-side position among overlapping items, 0-based, of `lanes`. */
  lane: number;
  lanes: number;
}

/** Minutes after local midnight. */
function minuteOfDay(d: Date): number {
  return d.getHours() * 60 + d.getMinutes();
}

/** How long an item lasts: its end, else an hour. */
function minutesLong(item: CalendarItem): number {
  if (!item.endsAt) return 60;
  return Math.max(15, (Date.parse(item.endsAt) - Date.parse(item.startsAt)) / 60_000);
}

/**
 * The hours a week grid shows: 08:00 to 20:00, stretched to hold every
 * timed item of the week.
 */
export function hourRange(items: CalendarItem[]): { start: number; end: number } {
  let start = 8;
  let end = 20;
  for (const item of items) {
    if (item.allDay) continue;
    const from = minuteOfDay(new Date(item.startsAt));
    start = Math.min(start, Math.floor(from / 60));
    end = Math.max(end, Math.min(24, Math.ceil((from + minutesLong(item)) / 60)));
  }
  return { start, end };
}

/**
 * Places one day's timed items in the grid starting at `startHour`.
 * Overlapping items share the column side by side.
 */
export function layoutDay(items: CalendarItem[], startHour: number): PlacedItem[] {
  const timed = items
    .filter((i) => !i.allDay)
    .map((item) => {
      const top = minuteOfDay(new Date(item.startsAt)) - startHour * 60;
      return { item, top, end: top + minutesLong(item) };
    })
    .sort((a, b) => a.top - b.top || b.end - a.end);
  const placed: PlacedItem[] = [];
  // Clusters of items that overlap one another share a lane count.
  let cluster: (PlacedItem & { end: number })[] = [];
  let clusterEnd = -Infinity;
  const flush = () => {
    const lanes = cluster.reduce((n, p) => Math.max(n, p.lane + 1), 1);
    for (const p of cluster) {
      placed.push({ item: p.item, top: p.top, height: p.height, lane: p.lane, lanes });
    }
    cluster = [];
  };
  for (const t of timed) {
    if (t.top >= clusterEnd) {
      flush();
      clusterEnd = -Infinity;
    }
    const busy = new Set(cluster.filter((p) => p.end > t.top).map((p) => p.lane));
    let lane = 0;
    while (busy.has(lane)) lane += 1;
    cluster.push({
      item: t.item,
      top: t.top,
      height: Math.max(30, t.end - t.top),
      lane,
      lanes: 1,
      end: t.end,
    });
    clusterEnd = Math.max(clusterEnd, t.end);
  }
  flush();
  return placed;
}

/** The colour group an item is shown in. */
export function itemTone(item: CalendarItem): 'interview' | 'event' | 'google' {
  return isInterview(item) ? 'interview' : item.source === 'GOOGLE' ? 'google' : 'event';
}
