/**
 * "Employers waiting for you" (user decision, 2026-12-30): the replies found
 * in Gmail that want something from the user (an answer, a test, a time for
 * an interview, a decision on an offer), one entry per application, until the
 * user marks it done. A newer request opens it again.
 *
 * Pure: the service feeds it the synced applications and what is done.
 */

export type EmployerAsk = 'QUESTION' | 'ASSESSMENT' | 'INTERVIEW' | 'OFFER';

export interface EmployerWaiting {
  applicationId: string;
  company: string;
  title: string;
  kind: EmployerAsk;
  /** The newest email's subject, sender and what it wants, as the inbox check wrote it. */
  subject: string;
  from: string;
  summary: string;
  inSpam: boolean;
  /** When Offerpath found it (ISO). */
  since: string;
  /** When they want it (ISO), or null when the email doesn't say. */
  dueAt: string | null;
  overdue: boolean;
  /** Past its deadline, or weeks without an answer: shown apart, never reminded. */
  older: boolean;
  /** How many of their emails still wait. */
  emails: number;
  /** Those emails, so "done" covers exactly what was shown. */
  replyIds: string[];
}

interface Item {
  application: Record<string, unknown>;
  job: Record<string, unknown>;
}

const DAY_MS = 86_400_000;
const ASKS: readonly string[] = ['QUESTION', 'ASSESSMENT', 'INTERVIEW', 'OFFER'];
/** Closed applications want nothing any more. */
const CLOSED: readonly string[] = ['REJECTED', 'WITHDRAWN'];
/** A missed deadline stays with the others this long: a late answer can still work. */
const KEEP_OVERDUE_MS = 2 * DAY_MS;
/** Without a deadline, a request is current for this long. */
const KEEP_UNDATED_MS = 21 * DAY_MS;

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const time = (v: unknown): number => (typeof v === 'string' ? Date.parse(v) : NaN);

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const DUE = '\\b(?:due|deadline|by|before|until)\\b[^.;]{0,24}?';
const MONTH_FIRST = new RegExp(
  `${DUE}\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`,
  'i',
);
const DAY_FIRST = new RegExp(
  `${DUE}\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH}(?![a-z])(?:,?\\s+(\\d{4}))?`,
  'i',
);

/** The last minute of a day in a time zone. */
export function endOfDay(year: number, month: number, day: number, timeZone: string): Date {
  const guess = Date.UTC(year, month, day, 23, 59);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(guess))
      .map((p) => [p.type, Number(p.value)]),
  );
  const shown = Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!);
  return new Date(guess - (shown - guess));
}

/**
 * A deadline the summary states ("It is due Monday, Jan 4."), for replies
 * found before the inbox check returned it by itself. The end of that day,
 * so a stated time is never shown later than it is by more than hours; null
 * when no date follows a word like "due" or "by".
 */
export function deadlineIn(summary: string, foundAt: Date, timeZone: string): Date | null {
  const a = MONTH_FIRST.exec(summary);
  const b = a ? null : DAY_FIRST.exec(summary);
  const found = a
    ? { month: a[1]!, day: a[2]!, year: a[3] }
    : b
      ? { month: b[2]!, day: b[1]!, year: b[3] }
      : null;
  if (!found) return null;
  const month = MONTHS.indexOf(found.month.slice(0, 3).toLowerCase());
  const day = Number(found.day);
  if (day < 1 || day > 31) return null;
  if (found.year) return endOfDay(Number(found.year), month, day, timeZone);
  // No year: the first such date from when the email was found.
  const year = foundAt.getUTCFullYear();
  const thisYear = endOfDay(year, month, day, timeZone);
  return thisYear.getTime() >= foundAt.getTime() - DAY_MS
    ? thisYear
    : endOfDay(year + 1, month, day, timeZone);
}

/** Everything that waits: current requests by deadline, then the newest; older ones last. */
export function employersWaiting(
  items: Item[],
  done: ReadonlySet<string>,
  now: Date,
  timeZone: string,
): EmployerWaiting[] {
  const out: EmployerWaiting[] = [];
  for (const { application, job } of items) {
    if (CLOSED.includes(str(application.status))) continue;
    const replies = (
      Array.isArray(application.replies) ? (application.replies as Record<string, unknown>[]) : []
    )
      .filter((r) => r !== null && typeof r === 'object')
      .sort((a, b) => (time(a.foundAt) || 0) - (time(b.foundAt) || 0));
    // A rejection, or an interview with a time, settles what came before it.
    const settled = replies
      .map(
        (r) =>
          r.kind === 'REJECTION' || (r.kind === 'INTERVIEW' && !Number.isNaN(time(r.interviewAt))),
      )
      .lastIndexOf(true);
    const open = replies
      .slice(settled + 1)
      .filter((r) => ASKS.includes(str(r.kind)) && str(r.id) !== '' && !done.has(str(r.id)));
    const newest = open.at(-1);
    if (!newest) continue;

    const foundAt = new Date(time(newest.foundAt) || now.getTime());
    const stated = time(newest.replyBy);
    const due = Number.isNaN(stated)
      ? deadlineIn(str(newest.summary), foundAt, timeZone)
      : new Date(stated);
    const late = due ? now.getTime() - due.getTime() : 0;
    out.push({
      applicationId: str(application.id),
      company: str(job.company),
      title: str(job.title),
      kind: str(newest.kind) as EmployerAsk,
      subject: str(newest.subject),
      from: str(newest.from),
      summary: str(newest.summary),
      inSpam: str(newest.folder).toUpperCase() === 'SPAM',
      since: foundAt.toISOString(),
      dueAt: due?.toISOString() ?? null,
      overdue: late > 0,
      older: due ? late > KEEP_OVERDUE_MS : now.getTime() - foundAt.getTime() > KEEP_UNDATED_MS,
      emails: open.length,
      replyIds: open.map((r) => str(r.id)),
    });
  }
  return out.sort(
    (a, b) =>
      Number(a.older) - Number(b.older) ||
      // Dated before undated, soonest first; then the newest request.
      (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9') ||
      b.since.localeCompare(a.since),
  );
}

const WANTS: Record<EmployerAsk, string> = {
  QUESTION: 'asked you something',
  ASSESSMENT: 'sent you a test or task',
  INTERVIEW: 'wants to arrange an interview',
  OFFER: 'made you an offer',
};

function dueWords(dueAt: string, timeZone: string): string {
  return new Date(dueAt)
    .toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone,
    })
    .replace(',', '');
}

/** A reminder's words for the requests that are current; null when none are. */
export function employerReminder(
  waiting: EmployerWaiting[],
  timeZone: string,
): { title: string; body: string; applicationId: string | null } | null {
  const current = waiting.filter((w) => !w.older);
  const first = current[0];
  if (!first) return null;
  const line = (w: EmployerWaiting) =>
    `${w.company || w.title} ${WANTS[w.kind]}${
      w.dueAt ? `, ${w.overdue ? 'was due' : 'due'} ${dueWords(w.dueAt, timeZone)}` : ''
    }`;
  if (current.length === 1) {
    return {
      title: `${first.company || 'An employer'} is waiting for you`,
      body: `${line(first)}. Mark it done once you have answered.`,
      applicationId: first.applicationId,
    };
  }
  return {
    title: `${current.length} employers are waiting for you`,
    body: current.slice(0, 4).map(line).join('. ') + '.',
    applicationId: null,
  };
}

/** Whether something is due within a day and a half (tonight or tomorrow). */
export function dueSoon(waiting: EmployerWaiting[], now: Date): EmployerWaiting[] {
  return waiting.filter(
    (w) => !w.older && w.dueAt !== null && Date.parse(w.dueAt) - now.getTime() <= 1.5 * DAY_MS,
  );
}
