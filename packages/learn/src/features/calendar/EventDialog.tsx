import { Alert, Button, Dialog, Field, Input, Select, Switch, Textarea } from '@offerpath/ui';
import { useState, type FormEvent } from 'react';

import { describeError } from '../../components/AiOffline';
import {
  dayKey,
  useSaveCalendarEvent,
  type CalendarEventInput,
  type CalendarEventKind,
  type CalendarItem,
} from '../../lib/calendar';
import { isoToLocalInputs, localDateTimeToIso } from '../../lib/when';

const KINDS: { value: CalendarEventKind; label: string }[] = [
  { value: 'EVENT', label: 'Event' },
  { value: 'REMINDER', label: 'Reminder' },
  { value: 'FOLLOW_UP', label: 'Follow-up' },
];

const REMINDERS: { value: string; label: string }[] = [
  { value: '', label: 'No reminder' },
  { value: '0', label: 'At the start' },
  { value: '10', label: '10 minutes before' },
  { value: '30', label: '30 minutes before' },
  { value: '60', label: '1 hour before' },
  { value: '1440', label: '1 day before' },
];

export interface EventDraft {
  title: string;
  date: string;
  allDay: boolean;
  start: string;
  end: string;
  kind: CalendarEventKind;
  remind: string;
  notes: string;
}

/** A draft as the API's input, or the problem to show. */
export function draftToInput(
  draft: EventDraft,
): { input: CalendarEventInput } | { problem: string } {
  const title = draft.title.trim();
  if (!title) return { problem: 'Give the event a title.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) return { problem: 'Choose a date.' };
  let startsAt: string;
  let endsAt: string | null = null;
  if (draft.allDay) {
    // An all-day event is its date, the same everywhere.
    startsAt = `${draft.date}T00:00:00.000Z`;
  } else {
    const start = localDateTimeToIso(draft.date, draft.start);
    if (!start) return { problem: 'Choose a start time.' };
    startsAt = start;
    if (draft.end) {
      const end = localDateTimeToIso(draft.date, draft.end);
      if (!end || new Date(end) <= new Date(start)) {
        return { problem: 'The end must be after the start.' };
      }
      endsAt = end;
    }
  }
  return {
    input: {
      title,
      startsAt,
      endsAt,
      allDay: draft.allDay,
      kind: draft.kind,
      remindMinutesBefore: draft.remind === '' ? null : Number(draft.remind),
      notes: draft.notes.trim() || null,
    },
  };
}

function initialDraft(item: CalendarItem | null, day: Date): EventDraft {
  if (!item) {
    return {
      title: '',
      date: dayKey(day),
      allDay: false,
      start: '10:00',
      end: '',
      kind: 'EVENT',
      remind: '30',
      notes: '',
    };
  }
  const start = isoToLocalInputs(item.startsAt);
  return {
    title: item.title,
    date: item.allDay ? item.startsAt.slice(0, 10) : start.date,
    allDay: item.allDay,
    start: item.allDay ? '10:00' : start.time,
    end: item.endsAt && !item.allDay ? isoToLocalInputs(item.endsAt).time : '',
    kind: item.kind ?? 'EVENT',
    remind: item.remindMinutesBefore === null ? '' : String(item.remindMinutesBefore),
    notes: item.notes ?? '',
  };
}

/** Adding or changing one of the user's own events. */
export function EventDialog({
  item,
  day,
  onClose,
}: {
  item: CalendarItem | null;
  day: Date;
  onClose: () => void;
}) {
  const save = useSaveCalendarEvent();
  const [draft, setDraft] = useState(() => initialDraft(item, day));
  const [problem, setProblem] = useState<string | null>(null);
  const set = <K extends keyof EventDraft>(key: K, value: EventDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const result = draftToInput(draft);
    if ('problem' in result) {
      setProblem(result.problem);
      return;
    }
    setProblem(null);
    save.mutate({ id: item?.eventId, input: result.input }, { onSuccess: onClose });
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => (o ? null : onClose())}
      title={item ? 'Change event' : 'Add event'}
      size="md"
      dismissable={false}
    >
      <form onSubmit={submit} className="col g4" aria-label="Event" noValidate>
        <Field label="Title">
          <Input
            value={draft.title}
            onChange={(e) => set('title', e.target.value)}
            placeholder="e.g. Follow up with Gravity"
            autoFocus
          />
        </Field>
        <div className="grid grid-halves g4">
          <Field label="Date">
            <Input type="date" value={draft.date} onChange={(e) => set('date', e.target.value)} />
          </Field>
          <Field label="Kind">
            <Select
              value={draft.kind}
              onChange={(e) => set('kind', e.target.value as CalendarEventKind)}
            >
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Switch checked={draft.allDay} onCheckedChange={(v) => set('allDay', v)}>
          All day
        </Switch>
        {draft.allDay ? null : (
          <div className="grid grid-halves g4">
            <Field label="Starts">
              <Input
                type="time"
                value={draft.start}
                onChange={(e) => set('start', e.target.value)}
              />
            </Field>
            <Field label="Ends (optional)">
              <Input type="time" value={draft.end} onChange={(e) => set('end', e.target.value)} />
            </Field>
          </div>
        )}
        <Field label="Remind me">
          <Select value={draft.remind} onChange={(e) => set('remind', e.target.value)}>
            {REMINDERS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Notes (optional)">
          <Textarea rows={3} value={draft.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
        {problem || save.error ? (
          <Alert status="error">{problem ?? describeError(save.error)}</Alert>
        ) : null}
        <div className="row g2 justify-end">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={save.isPending}>
            {item ? 'Save' : 'Add event'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
