import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CalendarPage } from '../features/calendar/CalendarPage';
import { ComingUp, dueNotifications } from '../features/calendar/ComingUp';
import { draftToInput } from '../features/calendar/EventDialog';
import {
  googleCalendarUrl,
  groupByDay,
  monthGrid,
  type CalendarItem,
  type CalendarView,
} from '../lib/calendar';

import { renderLearn, type RequestMock } from './harness';

const base: CalendarItem = {
  id: 'x',
  source: 'EVENT',
  title: 'x',
  startsAt: '2026-12-24T05:00:00.000Z',
  endsAt: null,
  allDay: false,
  location: null,
  notes: null,
  kind: null,
  remindMinutesBefore: null,
  company: null,
  role: null,
  round: null,
  mode: null,
  contact: null,
  applicationId: null,
  prepId: null,
  eventId: null,
};

const interview: CalendarItem = {
  ...base,
  id: 'interview:app1:i1',
  source: 'INTERVIEW',
  title: 'Technical R1 · Gravity',
  company: 'Gravity',
  role: 'Senior Full Stack Developer',
  round: 'Technical R1',
  mode: 'VIDEO',
  contact: 'Aarushi',
  applicationId: 'app1',
};

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

describe('calendar helpers', () => {
  it('builds an "Add to Google Calendar" link for an interview', () => {
    const url = new URL(googleCalendarUrl(interview));
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('text')).toBe('Technical R1 · Gravity');
    expect(url.searchParams.get('dates')).toBe('20261224T050000Z/20261224T060000Z');
    expect(url.searchParams.get('details')).toContain('Senior Full Stack Developer at Gravity');
    const allDay = new URL(
      googleCalendarUrl({ ...base, allDay: true, startsAt: '2026-12-25T00:00:00.000Z' }),
    );
    expect(allDay.searchParams.get('dates')).toBe('20261225/20261226');
  });

  it('shows six Monday-first weeks for a month and groups items by day', () => {
    const days = monthGrid(new Date(2026, 11, 15));
    expect(days).toHaveLength(42);
    expect(days[0]!.getDay()).toBe(1);
    expect(days.some((d) => d.getMonth() === 11 && d.getDate() === 1)).toBe(true);
    const grouped = groupByDay([
      { ...base, id: 'b', startsAt: '2026-12-25T00:00:00.000Z', allDay: true },
      { ...base, id: 'a', startsAt: '2026-12-25T00:00:00.000Z', allDay: true },
    ]);
    expect([...grouped.keys()]).toEqual(['2026-12-25']);
  });

  it('turns the event form into the API input, or says what is missing', () => {
    const draft = {
      title: ' Follow up ',
      date: '2026-12-26',
      allDay: false,
      start: '10:00',
      end: '',
      kind: 'FOLLOW_UP' as const,
      remind: '60',
      notes: '',
    };
    const ok = draftToInput(draft);
    expect('input' in ok && ok.input).toMatchObject({
      title: 'Follow up',
      kind: 'FOLLOW_UP',
      remindMinutesBefore: 60,
      endsAt: null,
    });
    expect(draftToInput({ ...draft, title: '' })).toEqual({ problem: 'Give the event a title.' });
    expect(draftToInput({ ...draft, end: '09:00' })).toEqual({
      problem: 'The end must be after the start.',
    });
    expect(draftToInput({ ...draft, allDay: true })).toMatchObject({
      input: { startsAt: '2026-12-26T00:00:00.000Z', allDay: true },
    });
  });

  it('notifies once a day ahead of an interview and once about an hour before', () => {
    const now = Date.parse('2026-12-23T06:00:00Z');
    const sent = new Set<string>();
    const first = dueNotifications([interview], sent, now);
    expect(first.map((d) => d.key)).toEqual(['interview:app1:i1:day']);
    first.forEach((d) => sent.add(d.key));
    expect(dueNotifications([interview], sent, now + 60_000)).toEqual([]);
    const hourBefore = Date.parse('2026-12-24T04:00:00Z');
    expect(dueNotifications([interview], sent, hourBefore).map((d) => d.key)).toEqual([
      'interview:app1:i1:hour',
    ]);
    // Own events and Google events never notify.
    expect(dueNotifications([{ ...base, id: 'e' }], new Set(), now)).toEqual([]);
  });
});

function api(view: CalendarView, extra: Record<string, unknown> = {}): RequestMock {
  return vi.fn(async (path: string, options?: { method?: string; body?: unknown }) => {
    if (path.startsWith('/calendar/events') && !options?.method) return view;
    if (path === '/calendar/google' && !options?.method) {
      return { linked: false, lastFetchedAt: null, lastError: null, available: true };
    }
    const key = `${options?.method ?? 'GET'} ${path.split('?')[0]}`;
    if (key in extra) return extra[key];
    throw new Error(`unexpected ${key}`);
  }) as RequestMock;
}

describe('CalendarPage', () => {
  it('shows interviews, own and Google events, and their details', async () => {
    const today = new Date();
    today.setHours(10, 0, 0, 0);
    const view: CalendarView = {
      items: [
        { ...interview, startsAt: today.toISOString() },
        {
          ...base,
          id: 'google:1',
          source: 'GOOGLE',
          title: 'Dentist',
          startsAt: today.toISOString(),
        },
      ],
      google: { linked: true, error: null },
    };
    const user = userEvent.setup();
    renderLearn(<CalendarPage />, { request: api(view) });

    expect(await screen.findByRole('button', { name: /Dentist/ })).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: /Technical R1 · Gravity/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('With Aarushi')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: /Add to Google Calendar/ })).toHaveAttribute(
      'href',
      expect.stringContaining('calendar.google.com/calendar/render'),
    );
    expect(within(dialog).getByRole('link', { name: 'Open the application' })).toBeInTheDocument();
  });

  it('links Google Calendar with the secret address in a hidden field', async () => {
    const request = api(
      { items: [], google: { linked: false, error: null } },
      {
        'PUT /calendar/google': {
          linked: true,
          lastFetchedAt: null,
          lastError: null,
          available: true,
        },
      },
    );
    const user = userEvent.setup();
    renderLearn(<CalendarPage />, { request });

    const field = await screen.findByLabelText('Secret address in iCal format');
    expect(field).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Show password' })).toBeInTheDocument();

    await user.type(field, 'https://example.com/cal.ics');
    await user.click(screen.getByRole('button', { name: 'Link Google Calendar' }));
    expect(
      await screen.findByText(/Paste the "Secret address in iCal format"/),
    ).toBeInTheDocument();

    await user.clear(field);
    const secret =
      'https://calendar.google.com/calendar/ical/ada%40gmail.com/private-abc/basic.ics';
    await user.type(field, secret);
    await user.click(screen.getByRole('button', { name: 'Link Google Calendar' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/calendar/google', {
        method: 'PUT',
        body: { icsUrl: secret },
      }),
    );
  });

  it('adds an event', async () => {
    const request = api(
      { items: [], google: { linked: false, error: null } },
      { 'POST /calendar/events': { ...base, id: 'event:e1', eventId: 'e1' } },
    );
    const user = userEvent.setup();
    renderLearn(<CalendarPage />, { request });

    await user.click(await screen.findByRole('button', { name: 'Add event' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Title'), 'Call the recruiter');
    await user.click(within(dialog).getByRole('button', { name: 'Add event' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/calendar/events',
        expect.objectContaining({
          method: 'POST',
          body: expect.objectContaining({ title: 'Call the recruiter', remindMinutesBefore: 30 }),
        }),
      ),
    );
  });
});

describe('ComingUp', () => {
  it('shows what is coming up once a day, interviews first, and notifies', async () => {
    const soon = new Date(Date.now() + 5 * 3_600_000).toISOString();
    const request = vi.fn(async () => ({
      items: [{ ...interview, startsAt: soon }],
      google: { linked: false, error: null },
    })) as RequestMock;
    const notify = vi.fn();
    const user = userEvent.setup();
    const { unmount } = renderLearn(<ComingUp notify={notify} />, { request });

    const dialog = await screen.findByRole('dialog', { name: 'Coming up' });
    expect(within(dialog).getByText('Technical R1 · Gravity')).toBeInTheDocument();
    await waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
    expect(notify.mock.calls[0]![1]).toContain('Technical R1 · Gravity');

    await user.click(within(dialog).getByRole('button', { name: 'Got it' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    unmount();

    // Dismissed for today, and the notification went out already.
    renderLearn(<ComingUp notify={notify} />, { request });
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(notify).toHaveBeenCalledTimes(1);
  });
});
