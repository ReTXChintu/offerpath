import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  Icon,
  IconButton,
  PageLayout,
  SegmentedControl,
  SidePanel,
  type BadgeVariant,
} from '@offerpath/ui';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';

import { describeError } from '../../components/AiOffline';
import { Spinner } from '../../components/ui';
import { learnPaths, LearnLink, useLearnNavigate } from '../../context';
import {
  addDays,
  dayKey,
  googleCalendarUrl,
  groupByDay,
  hourRange,
  isInterview,
  itemTone,
  layoutDay,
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
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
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
  const sameMonth = from.getMonth() === last.getMonth();
  const first = from.toLocaleDateString(
    'en-GB',
    sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'long' },
  );
  return `${first} – ${last.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
}

export function timeLabel(item: CalendarItem): string {
  if (item.allDay) return 'All day';
  return new Date(item.startsAt).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * The calendar (the redesign): the week as a time grid across the full
 * width, with the selected event in a side panel; interviews link to their
 * workspace. Month and Agenda views stay. Google Calendar, interviews,
 * interview preps and the user's own events in one place (docs/calendar.md).
 */
export function CalendarPage() {
  const [view, setView] = useState<View>('week');
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ item: CalendarItem | null; day: Date } | null>(null);
  const { from, to } = useMemo(() => rangeFor(view, anchor), [view, anchor]);
  const events = useCalendarEvents(from, to);
  const items = useMemo(() => events.data?.items ?? [], [events.data]);
  const byDay = useMemo(() => groupByDay(items), [items]);
  const google = events.data?.google;

  // Nothing picked yet: the next interview in view is shown.
  const nextInterview = useMemo(() => {
    const now = Date.now();
    return items.find((i) => isInterview(i) && Date.parse(i.startsAt) >= now) ?? null;
  }, [items]);
  const selected = items.find((i) => i.id === selectedId) ?? nextInterview;
  useEffect(() => {
    if (selectedId && !items.some((i) => i.id === selectedId) && !events.isLoading) {
      setSelectedId(null);
    }
  }, [items, selectedId, events.isLoading]);

  return (
    <PageLayout
      className="calendar-page"
      eyebrow="Calendar"
      title={<span aria-live="polite">{heading(view, anchor)}</span>}
      actions={
        <>
          <IconButton
            icon="chevronLeft"
            label="Previous"
            variant="ghost"
            onClick={() => setAnchor((a) => move(view, a, -1))}
          />
          <Button size="sm" onClick={() => setAnchor(startOfDay(new Date()))}>
            Today
          </Button>
          <IconButton
            icon="chevronRight"
            label="Next"
            variant="ghost"
            onClick={() => setAnchor((a) => move(view, a, 1))}
          />
          <SegmentedControl label="View" value={view} onChange={setView} options={VIEWS} />
          <Button
            variant="primary"
            icon="plus"
            onClick={() => setEditing({ item: null, day: anchor })}
          >
            Add event
          </Button>
        </>
      }
      sideWidth="minmax(280px, 340px)"
      mainWidth="minmax(0, 1fr)"
      side={
        <>
          <EventPanel
            item={selected}
            picked={selectedId !== null}
            onEdit={(item) => setEditing({ item, day: new Date(item.startsAt) })}
            onClose={() => setSelectedId(null)}
          />
          <GoogleCalendarCard />
        </>
      }
    >
      <Legend />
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
          onOpen={(i) => setSelectedId(i.id)}
          onAdd={(day) => setEditing({ item: null, day })}
        />
      ) : view === 'week' ? (
        <WeekGrid
          from={from}
          items={items}
          byDay={byDay}
          selectedId={selected?.id ?? null}
          onOpen={(i) => setSelectedId(i.id)}
        />
      ) : (
        <AgendaView from={from} byDay={byDay} onOpen={(i) => setSelectedId(i.id)} />
      )}

      {editing ? (
        <EventDialog item={editing.item} day={editing.day} onClose={() => setEditing(null)} />
      ) : null}
    </PageLayout>
  );
}

function Legend() {
  return (
    <div className="calendar-legend" aria-label="Colours">
      {(
        [
          ['interview', 'Interviews'],
          ['event', 'Your events'],
          ['google', 'Google Calendar'],
        ] as const
      ).map(([tone, label]) => (
        <span key={tone} className="row items-center g2">
          <span className={`calendar-dot calendar-${tone}`} aria-hidden />
          {label}
        </span>
      ))}
    </div>
  );
}

function Chip({ item, onOpen }: { item: CalendarItem; onOpen: (item: CalendarItem) => void }) {
  return (
    <button
      type="button"
      className={`calendar-chip calendar-${itemTone(item)}`}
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

/** One hour's height in the week grid, in pixels. */
const HOUR_PX = 48;

function WeekGrid({
  from,
  items,
  byDay,
  selectedId,
  onOpen,
}: {
  from: Date;
  items: CalendarItem[];
  byDay: Map<string, CalendarItem[]>;
  selectedId: string | null;
  onOpen: (item: CalendarItem) => void;
}) {
  const today = dayKey(new Date());
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const { start, end } = hourRange(items);
  const hours = Array.from({ length: end - start }, (_, i) => start + i);
  const allDay = days.map((d) => (byDay.get(dayKey(d)) ?? []).filter((i) => i.allDay));
  const style = { '--hour-px': `${HOUR_PX}px`, '--hours': end - start } as CSSProperties;
  return (
    <div className="calendar-grid" style={style} role="grid" aria-label="Week">
      <div className="calendar-grid-head" role="row">
        <span />
        {days.map((day) => {
          const key = dayKey(day);
          return (
            <span
              key={key}
              role="columnheader"
              className={`calendar-grid-day${key === today ? ' is-today' : ''}`}
              aria-current={key === today ? 'date' : undefined}
            >
              {day.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })}
              {key === today ? ' · today' : ''}
            </span>
          );
        })}
      </div>
      {allDay.some((list) => list.length > 0) ? (
        <div className="calendar-grid-allday" role="row">
          <span className="calendar-grid-hour">All day</span>
          {allDay.map((list, i) => (
            <div key={i} className="col g1" role="gridcell">
              {list.map((item) => (
                <Chip key={item.id} item={item} onOpen={onOpen} />
              ))}
            </div>
          ))}
        </div>
      ) : null}
      <div className="calendar-grid-body" role="row">
        <div className="calendar-grid-hours" aria-hidden>
          {hours.map((h) => (
            <span key={h} className="calendar-grid-hour">
              {String(h).padStart(2, '0')}:00
            </span>
          ))}
        </div>
        {days.map((day) => {
          const key = dayKey(day);
          return (
            <div
              key={key}
              role="gridcell"
              aria-label={day.toLocaleDateString('en-GB', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}
              className={`calendar-grid-col${key === today ? ' is-today' : ''}`}
            >
              {layoutDay(byDay.get(key) ?? [], start).map((p) => (
                <button
                  key={p.item.id}
                  type="button"
                  className={`calendar-block calendar-${itemTone(p.item)}${p.item.id === selectedId ? ' is-selected' : ''}`}
                  style={{
                    top: `${(p.top / 60) * HOUR_PX}px`,
                    height: `${(p.height / 60) * HOUR_PX - 4}px`,
                    left: `calc(${(p.lane / p.lanes) * 100}% + 2px)`,
                    width: `calc(${100 / p.lanes}% - 4px)`,
                  }}
                  aria-pressed={p.item.id === selectedId}
                  onClick={() => onOpen(p.item)}
                >
                  <strong className="calendar-block-title">
                    {timeLabel(p.item)} {p.item.title}
                  </strong>
                  {p.item.location ? (
                    <span className="calendar-block-meta">{p.item.location}</span>
                  ) : null}
                </button>
              ))}
            </div>
          );
        })}
      </div>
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

/** The selected event in the side panel: its details and where it leads. */
function EventPanel({
  item,
  picked,
  onEdit,
  onClose,
}: {
  item: CalendarItem | null;
  picked: boolean;
  onEdit: (item: CalendarItem) => void;
  onClose: () => void;
}) {
  const navigate = useLearnNavigate();
  const remove = useDeleteCalendarEvent();
  const [confirm, setConfirm] = useState(false);
  if (!item) {
    return (
      <SidePanel title="Pick an event" tone="dashed" labelledBy="event-h">
        <div className="t-small text-secondary">
          Its details show here: when, where, and the interview workspace it belongs to.
        </div>
      </SidePanel>
    );
  }
  const when = item.allDay
    ? new Date(item.startsAt).toLocaleDateString('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      })
    : new Date(item.startsAt).toLocaleString('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      });
  const interview = isInterview(item);
  return (
    <SidePanel
      tone={interview ? 'focus' : 'default'}
      eyebrow={picked ? SOURCE_LABEL[item.source] : `Next interview · ${SOURCE_LABEL[item.source]}`}
      eyebrowTone={interview ? 'needs-you' : 'muted'}
      title={item.title}
      labelledBy="event-h"
      action={
        picked ? <IconButton icon="x" label="Close" variant="ghost" onClick={onClose} /> : null
      }
    >
      <div className="t-small">{when}</div>
      <div className="row g2 wrap">
        {item.kind && item.kind !== 'EVENT' ? (
          <Badge>{item.kind === 'FOLLOW_UP' ? 'Follow-up' : 'Reminder'}</Badge>
        ) : null}
        {item.mode ? <Badge>{item.mode.toLowerCase()}</Badge> : null}
        {item.round ? <Badge variant={SOURCE_BADGE[item.source]}>{item.round}</Badge> : null}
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
      <div className="row g2 wrap">
        {item.prepId ? (
          <Button
            size="sm"
            variant="primary"
            onClick={() => navigate(learnPaths.interviewPrep(item.prepId!))}
          >
            Open the workspace
          </Button>
        ) : item.source === 'INTERVIEW' ? (
          <Button size="sm" variant="primary" onClick={() => navigate(learnPaths.interviewPrepNew)}>
            Make a workspace for it
          </Button>
        ) : null}
        {item.applicationId ? (
          <LearnLink
            to={learnPaths.application(item.applicationId)}
            className="btn btn-sm btn-ghost"
          >
            Open the application
          </LearnLink>
        ) : null}
      </div>
      <div className="row g2 wrap">
        {item.source !== 'GOOGLE' && !item.inGoogle ? (
          <a className="btn btn-sm" href={googleCalendarUrl(item)} target="_blank" rel="noreferrer">
            <Icon name="externalLink" size={14} /> Add to Google Calendar
          </a>
        ) : null}
        {item.eventId ? (
          <>
            <Button size="sm" icon="pencil" onClick={() => onEdit(item)}>
              Edit
            </Button>
            <Button size="sm" variant="danger" icon="trash" onClick={() => setConfirm(true)}>
              Delete
            </Button>
          </>
        ) : null}
        {item.source === 'GOOGLE' ? (
          <span className="t-caption text-secondary">
            From Google Calendar: shown, never edited.
          </span>
        ) : null}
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
    </SidePanel>
  );
}

export function reminderText(minutes: number): string {
  if (minutes === 0) return 'at the start';
  if (minutes % 1440 === 0) return `${minutes / 1440} ${minutes === 1440 ? 'day' : 'days'} before`;
  if (minutes % 60 === 0) return `${minutes / 60} ${minutes === 60 ? 'hour' : 'hours'} before`;
  return `${minutes} minutes before`;
}
