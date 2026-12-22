import { Inject, Injectable } from '@nestjs/common';
import type { CalendarEvent, CalendarEventKind } from '@offerpath/database';
import type ICAL from 'ical.js';

import type { AppConfig } from '@offerpath/config';

import { Problems } from '../../../common/http/problem-details.js';
import { decryptSecret, encryptSecret } from '../../../common/secrets/secret-box.js';
import { APP_CONFIG } from '../../../infrastructure/config/config.module.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { HuntViewsService } from '../../sync/application/hunt-views.service.js';
import { IcsParseError, eventsBetween, isGoogleIcsUrl, parseCalendar } from '../domain/ics.js';

import { IcsFetchError, IcsFetcher } from './ics-fetcher.js';

/** Where a calendar item comes from. */
export type CalendarSource = 'GOOGLE' | 'INTERVIEW' | 'PREP' | 'EVENT';

export interface CalendarItem {
  /** Unique across sources, e.g. `event:<id>`, `interview:<applicationId>:<interviewId>`. */
  id: string;
  source: CalendarSource;
  title: string;
  startsAt: string;
  endsAt: string | null;
  allDay: boolean;
  location: string | null;
  notes: string | null;
  /** Offerpath events only. */
  kind: CalendarEventKind | null;
  remindMinutesBefore: number | null;
  /** Interviews and preps. */
  company: string | null;
  role: string | null;
  round: string | null;
  mode: string | null;
  contact: string | null;
  /** What to open in Offerpath for this item. */
  applicationId: string | null;
  prepId: string | null;
  eventId: string | null;
  /** An interview or prep that is also in the user's Google Calendar (shown once). */
  inGoogle: boolean;
}

export interface GoogleLinkView {
  linked: boolean;
  lastFetchedAt: string | null;
  /** Why the calendar couldn't be read last time, in plain words. */
  lastError: string | null;
  /** False when the server has no ENCRYPTION_KEY, so no address can be saved. */
  available: boolean;
}

export interface CalendarView {
  items: CalendarItem[];
  google: { linked: boolean; error: string | null };
}

export interface EventInput {
  title: string;
  startsAt: string;
  endsAt?: string | null;
  allDay?: boolean;
  notes?: string | null;
  remindMinutesBefore?: number | null;
  kind?: CalendarEventKind;
}

/** A Google calendar is read again after this long. */
const CACHE_MS = 10 * 60_000;
const DAY_MS = 86_400_000;
/** The longest range one request may ask for. */
const MAX_RANGE_DAYS = 120;
/** Interviews and preps this far ahead are reminded about. */
const REMIND_INTERVIEWS_DAYS = 3;
/** A prep and a recorded interview this close together are the same interview. */
const SAME_INTERVIEW_MS = 30 * 60_000;

/**
 * The calendar: the user's Google Calendar (read through its secret iCal
 * address), the interviews recorded on their applications, their interview
 * preps and the events they add in Offerpath, in one list.
 *
 * The iCal address is a secret: stored encrypted, never returned, never
 * logged. Nor are the events read from it.
 */
@Injectable()
export class CalendarService {
  private readonly cache = new Map<string, { at: number; calendar: ICAL.Component }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly hunt: HuntViewsService,
    private readonly fetcher: IcsFetcher,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private get passphrase(): string {
    return this.config.env.ENCRYPTION_KEY;
  }

  private get available(): boolean {
    return this.passphrase.trim().length >= 16;
  }

  // --- Google Calendar link ---------------------------------------------------

  async googleView(userId: string): Promise<GoogleLinkView> {
    const link = await this.prisma.calendarLink.findUnique({ where: { userId } });
    return {
      linked: !!link,
      lastFetchedAt: link?.lastFetchedAt?.toISOString() ?? null,
      lastError: link?.lastError ?? null,
      available: this.available,
    };
  }

  async linkGoogle(userId: string, icsUrl: string): Promise<GoogleLinkView> {
    if (!this.available) {
      throw Problems.badRequest(
        'This server has no ENCRYPTION_KEY, so it cannot store a calendar address. Ask its owner to set one.',
      );
    }
    const url = icsUrl.trim();
    if (!isGoogleIcsUrl(url)) {
      throw Problems.badRequest(
        'Paste the "Secret address in iCal format" from Google Calendar. It starts with https://calendar.google.com/calendar/ical/ and ends with basic.ics.',
      );
    }
    // Read once before saving: an address that doesn't work would only fail later.
    let calendar: ICAL.Component;
    try {
      calendar = parseCalendar(await this.fetcher.fetch(url));
    } catch (error) {
      throw Problems.badRequest(readError(error));
    }
    const data = {
      icsCipher: encryptSecret(url, this.passphrase),
      lastFetchedAt: new Date(),
      lastError: null,
    };
    await this.prisma.calendarLink.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
    this.cache.set(userId, { at: Date.now(), calendar });
    return this.googleView(userId);
  }

  async unlinkGoogle(userId: string): Promise<GoogleLinkView> {
    await this.prisma.calendarLink.deleteMany({ where: { userId } });
    this.cache.delete(userId);
    return this.googleView(userId);
  }

  /** The linked calendar, from the cache while it is fresh. Null when not linked. */
  private async googleCalendar(
    userId: string,
  ): Promise<{ calendar: ICAL.Component | null; error: string | null; linked: boolean }> {
    const cached = this.cache.get(userId);
    if (cached && Date.now() - cached.at < CACHE_MS) {
      return { calendar: cached.calendar, error: null, linked: true };
    }
    const link = await this.prisma.calendarLink.findUnique({ where: { userId } });
    if (!link) return { calendar: null, error: null, linked: false };
    try {
      const url = decryptSecret(link.icsCipher, this.passphrase);
      const calendar = parseCalendar(await this.fetcher.fetch(url));
      this.cache.set(userId, { at: Date.now(), calendar });
      await this.prisma.calendarLink.update({
        where: { userId },
        data: { lastFetchedAt: new Date(), lastError: null },
      });
      return { calendar, error: null, linked: true };
    } catch (error) {
      const message = readError(error);
      await this.prisma.calendarLink.update({ where: { userId }, data: { lastError: message } });
      // An older copy is better than nothing while Google is down.
      return { calendar: cached?.calendar ?? null, error: message, linked: true };
    }
  }

  // --- The merged calendar ------------------------------------------------------

  async events(userId: string, from: Date, to: Date): Promise<CalendarView> {
    if (!(from.getTime() < to.getTime())) throw Problems.badRequest('"from" must be before "to".');
    if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * DAY_MS) {
      throw Problems.badRequest(`Ask for at most ${MAX_RANGE_DAYS} days at a time.`);
    }
    const [google, interviews, preps, events] = await Promise.all([
      this.googleCalendar(userId),
      this.hunt.interviewsBetween(userId, from, to),
      this.prisma.interviewPrep.findMany({
        where: { userId, scheduledAt: { gte: from, lt: to } },
        select: { id: true, company: true, role: true, scheduledAt: true },
      }),
      this.prisma.calendarEvent.findMany({
        where: {
          userId,
          OR: [
            { startsAt: { gte: from, lt: to } },
            { startsAt: { lt: from }, endsAt: { gt: from } },
          ],
        },
      }),
    ]);

    const items: CalendarItem[] = [];
    const usedPreps = new Set<string>();
    for (const found of interviews) {
      const at = Date.parse(String(found.interview.scheduledAt));
      const prep = preps.find(
        (p) =>
          !usedPreps.has(p.id) &&
          Math.abs(p.scheduledAt.getTime() - at) <= SAME_INTERVIEW_MS &&
          (!p.company || sameName(p.company, found.company)),
      );
      if (prep) usedPreps.add(prep.id);
      const round = text(found.interview.round);
      items.push({
        ...blank(),
        id: `interview:${found.applicationId}:${text(found.interview.id) ?? at}`,
        source: 'INTERVIEW',
        title: `${round ?? 'Interview'} · ${found.company || 'Interview'}`,
        startsAt: new Date(at).toISOString(),
        notes: text(found.interview.notes),
        company: found.company || null,
        role: found.title || null,
        round,
        mode: text(found.interview.mode),
        contact: text(found.interview.contact),
        applicationId: found.applicationId,
        prepId: prep?.id ?? null,
      });
    }
    for (const prep of preps) {
      if (usedPreps.has(prep.id)) continue;
      items.push({
        ...blank(),
        id: `prep:${prep.id}`,
        source: 'PREP',
        title: `Interview · ${prep.company ?? prep.role ?? 'interview'}`,
        startsAt: prep.scheduledAt.toISOString(),
        company: prep.company,
        role: prep.role,
        prepId: prep.id,
      });
    }
    for (const event of events) items.push(eventItem(event));
    if (google.calendar) {
      for (const g of eventsBetween(google.calendar, from, to)) {
        // The interview invite in Google and the interview recorded in
        // Offerpath are one interview: show it once, with Google's details.
        const same = items.find(
          (i) =>
            (i.source === 'INTERVIEW' || i.source === 'PREP') &&
            !i.inGoogle &&
            Math.abs(Date.parse(i.startsAt) - g.startsAt.getTime()) <= SAME_INTERVIEW_MS &&
            mentions([g.title, g.notes, g.location].filter(Boolean).join(' '), i.company),
        );
        if (same) {
          same.inGoogle = true;
          same.endsAt ??= g.endsAt?.toISOString() ?? null;
          same.location ??= g.location;
          continue;
        }
        items.push({
          ...blank(),
          id: `google:${g.id}`,
          source: 'GOOGLE',
          title: g.title,
          startsAt: g.startsAt.toISOString(),
          endsAt: g.endsAt?.toISOString() ?? null,
          allDay: g.allDay,
          location: g.location,
          notes: g.notes,
        });
      }
    }
    items.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    return { items, google: { linked: google.linked, error: google.error } };
  }

  /**
   * What to remind the user about when they open Offerpath: interviews and
   * preps in the next three days first, then today's events and those whose
   * reminder falls in the next day. `tzOffsetMinutes` is the browser's
   * `getTimezoneOffset()`, which decides where "today" starts.
   */
  async reminders(userId: string, tzOffsetMinutes = 0, now = new Date()): Promise<CalendarView> {
    const offset = Number.isFinite(tzOffsetMinutes) ? tzOffsetMinutes * 60_000 : 0;
    const local = now.getTime() - offset;
    const dayStart = new Date(local - (local % DAY_MS) + offset);
    const dayEnd = new Date(dayStart.getTime() + DAY_MS);
    const horizon = new Date(now.getTime() + REMIND_INTERVIEWS_DAYS * DAY_MS);
    const from = dayStart.getTime() < now.getTime() ? dayStart : now;
    const to = new Date(Math.max(horizon.getTime(), dayEnd.getTime()));
    const view = await this.events(userId, from, to);

    const interview = (i: CalendarItem) => i.source === 'INTERVIEW' || i.source === 'PREP';
    const items = view.items.filter((item) => {
      const start = Date.parse(item.startsAt);
      const end = item.endsAt ? Date.parse(item.endsAt) : start;
      if (interview(item)) return start >= now.getTime() && start < horizon.getTime();
      const today = start < dayEnd.getTime() && Math.max(end, start) >= dayStart.getTime();
      const remindAt =
        item.remindMinutesBefore !== null ? start - item.remindMinutesBefore * 60_000 : null;
      const remindSoon =
        remindAt !== null && start >= now.getTime() && remindAt < now.getTime() + DAY_MS;
      return today || remindSoon;
    });
    items.sort(
      (a, b) => Number(interview(b)) - Number(interview(a)) || a.startsAt.localeCompare(b.startsAt),
    );
    return { items, google: view.google };
  }

  // --- Events added in Offerpath ------------------------------------------------

  async createEvent(userId: string, input: EventInput): Promise<CalendarItem> {
    const event = await this.prisma.calendarEvent.create({
      data: { userId, ...eventData(input) },
    });
    return eventItem(event);
  }

  async updateEvent(userId: string, id: string, input: Partial<EventInput>): Promise<CalendarItem> {
    const existing = await this.prisma.calendarEvent.findFirst({ where: { id, userId } });
    if (!existing) throw Problems.notFound('Event');
    const event = await this.prisma.calendarEvent.update({
      where: { id: existing.id },
      data: eventData({ ...existingInput(existing), ...input }),
    });
    return eventItem(event);
  }

  async deleteEvent(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.calendarEvent.deleteMany({ where: { id, userId } });
    if (count === 0) throw Problems.notFound('Event');
  }
}

function blank(): Omit<CalendarItem, 'id' | 'source' | 'title' | 'startsAt'> {
  return {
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
    inGoogle: false,
  };
}

function eventItem(event: CalendarEvent): CalendarItem {
  return {
    ...blank(),
    id: `event:${event.id}`,
    source: 'EVENT',
    title: event.title,
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt?.toISOString() ?? null,
    allDay: event.allDay,
    notes: event.notes,
    kind: event.kind,
    remindMinutesBefore: event.remindMinutesBefore,
    eventId: event.id,
  };
}

function eventData(input: EventInput) {
  const startsAt = new Date(input.startsAt);
  const endsAt = input.endsAt ? new Date(input.endsAt) : null;
  if (endsAt && endsAt.getTime() < startsAt.getTime()) {
    throw Problems.badRequest('The end is before the start.');
  }
  return {
    title: input.title.trim(),
    startsAt,
    endsAt,
    allDay: input.allDay ?? false,
    notes: input.notes?.trim() || null,
    remindMinutesBefore: input.remindMinutesBefore ?? null,
    kind: input.kind ?? 'EVENT',
  };
}

function existingInput(event: CalendarEvent): EventInput {
  return {
    title: event.title,
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt?.toISOString() ?? null,
    allDay: event.allDay,
    notes: event.notes,
    remindMinutesBefore: event.remindMinutesBefore,
    kind: event.kind,
  };
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function sameName(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  return norm(a) === norm(b);
}

/** Words that say nothing about which company it is. */
const GENERIC = new Set(
  'the and of company companies technologies technology tech solutions solution services service software systems labs lab group private pvt limited ltd llp inc llc corp corporation co india global consulting engineering digital infotech info it'.split(
    ' ',
  ),
);

/**
 * Whether `text` (a Google event's title, description and place) names the
 * company. Without a company, an event that says "interview" counts.
 */
function mentions(text: string, company: string | null): boolean {
  const words = (s: string) =>
    s
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 0);
  const said = new Set(words(text));
  if (!company) return said.has('interview');
  const own = words(company).filter((w) => !GENERIC.has(w) && w.length >= 3);
  if (own.length === 0) return words(company).every((w) => said.has(w));
  return own.some((w) => said.has(w));
}

function readError(error: unknown): string {
  if (error instanceof IcsFetchError) return error.message;
  if (error instanceof IcsParseError) {
    return 'That address did not return a calendar. Copy the "Secret address in iCal format" again.';
  }
  return 'The calendar could not be read.';
}
