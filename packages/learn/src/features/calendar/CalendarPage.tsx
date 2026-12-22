import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  Icon,
  PageHeader,
  SegmentedControl,
  type BadgeVariant,
} from '@offerpath/ui';
import { useMemo, useState } from 'react';

import { describeError } from '../../components/AiOffline';
import { Spinner } from '../../components/ui';
import { learnPaths, LearnLink } from '../../context';
import {
  addDays,
  dayKey,
  googleCalendarUrl,
  groupByDay,
  monthGrid,
  startOfDay,
  startOfWeek,
  useCalendarEvents,
  useDeleteCalendarEvent,
  type CalendarItem,
  type CalendarSource,
} from '../../lib/calendar';

import { EventDialog } from './EventDialog';
import { GoogleCalendarCard } from './GoogleCalendarCard';

type View = 'month' | 'week' | 'agenda';

const VIEWS = [
  { value: 'month', label: 'Month' },
  { value: 'week', label: 'Week' },
  { value: 'agenda', label: 'Agenda' },
] as const;

/** How many days the agenda lists from the chosen day. */
const AGENDA_DAYS = 30;

export const SOURCE_LABEL: Record<CalendarSource, string> = {
  INTERVIEW: 'Interview',
  PREP: 'Interview prep',
  EVENT: 'Offerpath',
  GOOGLE: 'Google',
};

const SOURCE_BADGE: Record<CalendarSource, BadgeVariant> = {
  INTERVIEW: 'success',
  PREP: 'success',
  EVENT: 'primary',
  GOOGLE: 'neutral',
};

/** The range one view shows around `anchor`. */
function rangeFor(view: View, anchor: Date): { from: Date; to: Date } {
  if (view === 'month') {
    const days = monthGrid(anchor);
    return { from: days[0]!, to: addDays(days[days.length - 1]!, 1) };
  }
  if (view === 'week') {
    const from = startOfWeek(anchor);
    return { from, to: addDays(from, 7) };
  }
  const from = startOfDay(anchor);
  return { from, to: addDays(from, AGENDA_DAYS) };
}

function move(view: View, anchor: Date, step: -1 | 1): Date {
  if (view === 'month') return new Date(anchor.getFullYear(), anchor.getMonth() + step, 1);
  return addDays(anchor, step * (view === 'week' ? 7 : AGENDA_DAYS));
}

function heading(view: View, anchor: Date): string {
  if (view === 'month') {
    return anchor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }
  const { from, to } = rangeFor(view, anchor);
  const last = addDays(to, -1);
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  return `${from.toLocaleDateString(undefined, opts)} – ${last.toLocaleDateString(undefined, {
    ...opts,
    year: 'numeric',
  })}`;
}

export function timeLabel(item: CalendarItem): string {
  if (item.allDay) return 'All day';
  return new Date(item.startsAt).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * The calendar: Google Calendar, interviews recorded on applications,
 * interview preps and the user's own events in one place (docs/calendar.md).
 */
export function CalendarPage() {
  const [view, setView] = useState<View>('month');
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()));
  const [open, setOpen] = useState<CalendarItem | null>(null);
  const [editing, setEditing] = useState<{ item: CalendarItem | null; day: Date } | null>(null);
  const { from, to } = useMemo(() => rangeFor(view, anchor), [view, anchor]);
  const events = useCalendarEvents(from, to);
  const byDay = useMemo(() => groupByDay(events.data?.items ?? []), [events.data]);
  const google = events.data?.google;

  return (
    <div>
      <PageHeader
        eyebrow="Plan"
        title="Calendar"
        subtitle="Your interviews, interview preps, your own events and your Google Calendar, in one place."
        actions={
          <Button
            variant="primary"
            icon="plus"
            onClick={() => setEditing({ item: null, day: anchor })}
          >
            Add event
          </Button>
        }
      />

      <div className="calendar-layout">
        <section aria-label="Calendar" className="col g4" style={{ minWidth: 0 }}>
          <div className="row items-center justify-between g3 wrap">
            <div className="row items-center g2">
              <Button
                size="sm"
                variant="ghost"
                icon="chevronLeft"
                aria-label="Previous"
                onClick={() => setAnchor((a) => move(view, a, -1))}
              />
              <Button size="sm" onClick={() => setAnchor(startOfDay(new Date()))}>
                Today
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon="chevronRight"
                aria-label="Next"
                onClick={() => setAnchor((a) => move(view, a, 1))}
              />
              <h2 className="t-h3" aria-live="polite">
                {heading(view, anchor)}
              </h2>
            </div>
            <SegmentedControl label="View" value={view} onChange={setView} options={VIEWS} />
          </div>

          {google?.error ? (
            <Alert status="warning" title="Google Calendar could not be read">
              {google.error}
            </Alert>
          ) : null}

          {events.isLoading ? (
            <Spinner label="Loading your calendar" />
          ) : events.error ? (
            <Alert
              status="error"
              title="Your calendar did not load"
              actions={
                <Button size="sm" onClick={() => void events.refetch()}>
                  Try again
                </Button>
              }
            >
              {describeError(events.error)}
            </Alert>
          ) : view === 'month' ? (
            <MonthView
              anchor={anchor}
              byDay={byDay}
              onOpen={setOpen}
              onAdd={(day) => setEditing({ item: null, day })}
            />
          ) : view === 'week' ? (
            <WeekView from={from} byDay={byDay} onOpen={setOpen} />
          ) : (
            <AgendaView from={from} byDay={byDay} onOpen={setOpen} />
          )}
        </section>

        <aside className="col g4" aria-label="Calendar settings">
          <GoogleCalendarCard />
          <Legend />
        </aside>
      </div>

      {open ? (
        <ItemDialog
          item={open}
          onClose={() => setOpen(null)}
          onEdit={() => {
            setEditing({ item: open, day: new Date(open.startsAt) });
            setOpen(null);
          }}
        />
      ) : null}
      {editing ? (
        <EventDialog item={editing.item} day={editing.day} onClose={() => setEditing(null)} />
      ) : null}
    </div>
  );
}

function Legend() {
  return (
    <div className="card col g2" aria-label="Colours">
      {(['INTERVIEW', 'EVENT', 'GOOGLE'] as const).map((source) => (
        <div key={source} className="row items-center g2 t-small">
          <span className={`calendar-dot calendar-${source.toLowerCase()}`} aria-hidden />
          {source === 'INTERVIEW' ? 'Interviews and preps' : SOURCE_LABEL[source]}
        </div>
      ))}
    </div>
  );
}

function Chip({ item, onOpen }: { item: CalendarItem; onOpen: (item: CalendarItem) => void }) {
  const source = item.source === 'PREP' ? 'interview' : item.source.toLowerCase();
  return (
    <button
      type="button"
      className={`calendar-chip calendar-${source}`}
      onClick={() => onOpen(item)}
      title={`${timeLabel(item)} · ${item.title}`}
    >
      {item.allDay ? null : <span className="calendar-chip-time">{timeLabel(item)}</span>}
      <span className="truncate">{item.title}</span>
    </button>
  );
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** A month cell shows this many items, then "+ n more". */
const PER_CELL = 3;

function MonthView({
  anchor,
  byDay,
  onOpen,
  onAdd,
}: {
  anchor: Date;
  byDay: Map<string, CalendarItem[]>;
  onOpen: (item: CalendarItem) => void;
  onAdd: (day: Date) => void;
}) {
  const today = dayKey(new Date());
  const [expanded, setExpanded] = useState<string | null>(null);
  return (
    <div className="calendar-month" role="grid" aria-label="Month">
      {WEEKDAYS.map((d) => (
        <div key={d} className="calendar-weekday" role="columnheader">
          {d}
        </div>
      ))}
      {monthGrid(anchor).map((day) => {
        const key = dayKey(day);
        const items = byDay.get(key) ?? [];
        const shown = expanded === key ? items : items.slice(0, PER_CELL);
        const outside = day.getMonth() !== anchor.getMonth();
        return (
          <div
            key={key}
            role="gridcell"
            className={`calendar-cell${outside ? ' outside' : ''}${key === today ? ' today' : ''}`}
          >
            <button
              type="button"
              className="calendar-date"
              aria-label={`Add an event on ${day.toLocaleDateString()}`}
              onClick={() => onAdd(day)}
            >
              {day.getDate()}
            </button>
            {shown.map((item) => (
              <Chip key={item.id} item={item} onOpen={onOpen} />
            ))}
            {items.length > shown.length ? (
              <button type="button" className="calendar-more" onClick={() => setExpanded(key)}>
                + {items.length - shown.length} more
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function WeekView({
  from,
  byDay,
  onOpen,
}: {
  from: Date;
  byDay: Map<string, CalendarItem[]>;
  onOpen: (item: CalendarItem) => void;
}) {
  const today = dayKey(new Date());
  return (
    <div className="calendar-week">
      {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((day) => {
        const key = dayKey(day);
        const items = byDay.get(key) ?? [];
        return (
          <section
            key={key}
            className={`calendar-week-day card${key === today ? ' today' : ''}`}
            aria-label={day.toLocaleDateString()}
          >
            <div className="t-h4 mb2">
              {day.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}
            </div>
            {items.length === 0 ? (
              <div className="t-caption">Free</div>
            ) : (
              <div className="col g1">
                {items.map((item) => (
                  <Chip key={item.id} item={item} onOpen={onOpen} />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

function AgendaView({
  from,
  byDay,
  onOpen,
}: {
  from: Date;
  byDay: Map<string, CalendarItem[]>;
  onOpen: (item: CalendarItem) => void;
}) {
  const days = Array.from({ length: AGENDA_DAYS }, (_, i) => addDays(from, i)).filter(
    (day) => (byDay.get(dayKey(day)) ?? []).length > 0,
  );
  if (days.length === 0) {
    return <div className="card t-small">Nothing in the next {AGENDA_DAYS} days.</div>;
  }
  return (
    <div className="col g4">
      {days.map((day) => (
        <section key={dayKey(day)} aria-label={day.toLocaleDateString()}>
          <h3 className="t-h4 mb2">
            {day.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
          </h3>
          <div className="col g2">
            {(byDay.get(dayKey(day)) ?? []).map((item) => (
              <button
                key={item.id}
                type="button"
                className="card card-hover row items-center g3 calendar-agenda-row"
                onClick={() => onOpen(item)}
              >
                <span className="t-small calendar-agenda-time">{timeLabel(item)}</span>
                <span className="truncate" style={{ flex: 1, minWidth: 0 }}>
                  {item.title}
                </span>
                <Badge variant={SOURCE_BADGE[item.source]} size="sm">
                  {SOURCE_LABEL[item.source]}
                </Badge>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function ItemDialog({
  item,
  onClose,
  onEdit,
}: {
  item: CalendarItem;
  onClose: () => void;
  onEdit: () => void;
}) {
  const remove = useDeleteCalendarEvent();
  const [confirm, setConfirm] = useState(false);
  const when = item.allDay
    ? new Date(item.startsAt).toLocaleDateString(undefined, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      })
    : new Date(item.startsAt).toLocaleString(undefined, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      });

  return (
    <Dialog
      open
      onOpenChange={(o) => (o ? null : onClose())}
      title={item.title}
      description={when}
      footer={
        <>
          {item.source !== 'GOOGLE' && !item.inGoogle ? (
            <a
              className="btn btn-sm"
              href={googleCalendarUrl(item)}
              target="_blank"
              rel="noreferrer"
            >
              <Icon name="externalLink" size={14} /> Add to Google Calendar
            </a>
          ) : null}
          {item.eventId ? (
            <>
              <Button size="sm" icon="pencil" onClick={onEdit}>
                Edit
              </Button>
              <Button size="sm" variant="danger" icon="trash" onClick={() => setConfirm(true)}>
                Delete
              </Button>
            </>
          ) : null}
        </>
      }
    >
      <div className="col g3">
        <div className="row g2 wrap">
          <Badge variant={SOURCE_BADGE[item.source]}>{SOURCE_LABEL[item.source]}</Badge>
          {item.kind && item.kind !== 'EVENT' ? (
            <Badge>{item.kind === 'FOLLOW_UP' ? 'Follow-up' : 'Reminder'}</Badge>
          ) : null}
          {item.mode ? <Badge>{item.mode.toLowerCase()}</Badge> : null}
        </div>
        {item.role && item.company ? (
          <div className="t-small">
            {item.role} at {item.company}
          </div>
        ) : null}
        {item.contact ? <div className="t-small">With {item.contact}</div> : null}
        {item.location ? (
          <div className="t-small row items-center g1">
            <Icon name="mapPin" size={12} /> {item.location}
          </div>
        ) : null}
        {item.notes ? <div className="t-small calendar-notes">{item.notes}</div> : null}
        {item.remindMinutesBefore !== null ? (
          <div className="t-caption row items-center g1">
            <Icon name="bell" size={12} /> Reminder {reminderText(item.remindMinutesBefore)}
          </div>
        ) : null}
        <div className="row g3 wrap">
          {item.applicationId ? (
            <LearnLink to={learnPaths.application(item.applicationId)} className="text-primary-c">
              Open the application
            </LearnLink>
          ) : null}
          {item.prepId ? (
            <LearnLink to={learnPaths.interviewPrep(item.prepId)} className="text-primary-c">
              Open the interview prep
            </LearnLink>
          ) : item.source === 'INTERVIEW' ? (
            <LearnLink to={learnPaths.interviewPrepNew} className="text-primary-c">
              Prepare for this interview
            </LearnLink>
          ) : null}
        </div>
      </div>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Delete this event?"
        description={item.title}
        confirmLabel="Delete"
        destructive
        onConfirm={() =>
          remove.mutate(item.eventId!, {
            onSuccess: () => {
              setConfirm(false);
              onClose();
            },
          })
        }
      />
    </Dialog>
  );
}

export function reminderText(minutes: number): string {
  if (minutes === 0) return 'at the start';
  if (minutes % 1440 === 0) return `${minutes / 1440} ${minutes === 1440 ? 'day' : 'days'} before`;
  if (minutes % 60 === 0) return `${minutes / 60} ${minutes === 60 ? 'hour' : 'hours'} before`;
  return `${minutes} minutes before`;
}
