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
