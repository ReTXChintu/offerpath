import { Alert, Badge, Button, ConfirmDialog, Field, Panel, PasswordInput } from '@offerpath/ui';
import { useState, type FormEvent } from 'react';

import { describeError } from '../../components/AiOffline';
import {
  useGoogleCalendarLink,
  useLinkGoogleCalendar,
  useUnlinkGoogleCalendar,
} from '../../lib/calendar';

const SECRET_ADDRESS = /^https:\/\/calendar\.google\.com\/calendar\/ical\/.+\/basic\.ics$/;

/**
 * Linking a Google Calendar by its secret iCal address. Read-only: Offerpath
 * shows the events and never changes them. The address is a secret (anyone
 * who has it can read the calendar), so it is typed into a hidden field,
 * stored encrypted and never shown again.
 */
export function GoogleCalendarCard() {
  const link = useGoogleCalendarLink();
  const save = useLinkGoogleCalendar();
  const unlink = useUnlinkGoogleCalendar();
  const [address, setAddress] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const view = link.data;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const url = address.trim();
    if (!SECRET_ADDRESS.test(url)) {
      setProblem(
        'Paste the "Secret address in iCal format". It starts with https://calendar.google.com/calendar/ical/ and ends with basic.ics.',
      );
      return;
    }
    setProblem(null);
    save.mutate(url, { onSuccess: () => setAddress('') });
  };

  return (
    <Panel
      title="Google Calendar"
      action={
        view?.linked ? (
          <Badge variant="success" icon="check">
            Linked
          </Badge>
        ) : (
          <Badge>Not linked</Badge>
        )
      }
    >
      {link.error ? (
        <Alert status="error">{describeError(link.error, 'This did not load.')}</Alert>
      ) : null}
      {view && !view.available ? (
        <Alert status="warning" title="This server cannot store the address" className="mb3">
          The server owner must set ENCRYPTION_KEY before a calendar can be linked.
        </Alert>
      ) : null}

      {view?.linked ? (
        <div className="col g3">
          <div className="t-small">
            Your Google Calendar shows here alongside your interviews. Offerpath only reads it.
            {view.lastFetchedAt
              ? ` Last read ${new Date(view.lastFetchedAt).toLocaleString()}.`
              : null}
          </div>
          {view.lastError ? <Alert status="warning">{view.lastError}</Alert> : null}
          <div>
            <Button size="sm" variant="danger" onClick={() => setConfirm(true)}>
              Unlink
            </Button>
          </div>
          <ConfirmDialog
            open={confirm}
            onOpenChange={setConfirm}
            title="Unlink Google Calendar?"
            description="Offerpath forgets the address. Your Google Calendar itself is not changed."
            confirmLabel="Unlink"
            destructive
            loading={unlink.isPending}
            onConfirm={() => unlink.mutate(undefined, { onSuccess: () => setConfirm(false) })}
          />
        </div>
      ) : (
        <form onSubmit={submit} className="col g3" aria-label="Link Google Calendar" noValidate>
          <ol className="t-small calendar-steps">
            <li>
              Open{' '}
              <a
                href="https://calendar.google.com/calendar/r/settings"
                target="_blank"
                rel="noreferrer"
                className="text-primary-c"
              >
                Google Calendar settings
              </a>{' '}
              on a computer.
            </li>
            <li>Under &quot;Settings for my calendars&quot;, click your calendar.</li>
            <li>Open &quot;Integrate calendar&quot;.</li>
            <li>
              Copy the <strong>Secret address in iCal format</strong> (click the eye to show it).
            </li>
            <li>Paste it below. Keep it private: anyone with it can read your calendar.</li>
          </ol>
          <Field
            label="Secret address in iCal format"
            hint="Stored encrypted and never shown again. Offerpath only reads the calendar."
            error={problem ?? (save.error ? describeError(save.error) : undefined)}
          >
            <PasswordInput
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                setProblem(null);
              }}
              placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
              autoComplete="off"
              disabled={view ? !view.available : false}
            />
          </Field>
          <div>
            <Button
              type="submit"
              variant="primary"
              loading={save.isPending}
              disabled={!address.trim() || (view ? !view.available : false)}
            >
              Link Google Calendar
            </Button>
          </div>
        </form>
      )}
    </Panel>
  );
}
