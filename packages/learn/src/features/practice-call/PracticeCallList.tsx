import { Alert, Button, Field, Icon, Input, PageHeader, Panel, Select } from '@offerpath/ui';
import { useEffect, useState } from 'react';

import { Spinner } from '../../components/ui';
import { learnPaths, LearnLink, useLearnNavigate } from '../../context';
import { useInterviewPreps } from '../../lib/interview-prep';
import {
  callErrorMessage,
  CONSENT_REMINDER,
  HEADPHONES_NOTE,
  markCallAutoStart,
  takeCallPrep,
  usePracticeCallReady,
  usePracticeCalls,
  useStartPracticeCall,
  type PracticeCallSummary,
} from '../../lib/practice-call';
import { formatWhen } from '../../lib/when';
import { formatScore } from '../interview-prep/shared';

import { usePracticeCallDeps } from './deps';
import { CallNeedsOpenAiKey, CallStatusBadge } from './shared';

/**
 * Whether this app can hear a call: the desktop on Windows. Null while it's
 * being asked; `reason` says why not.
 */
export function useCanHearCall(): { can: boolean | null; reason: string | null } {
  const { audio } = usePracticeCallDeps();
  const [state, setState] = useState<{ can: boolean | null; reason: string | null }>(() =>
    audio
      ? { can: null, reason: null }
      : { can: false, reason: 'Practice call listens in the Offerpath desktop app on Windows.' },
  );
  useEffect(() => {
    if (!audio) return;
    let live = true;
    audio
      .supported()
      .then((s) => live && setState({ can: s.supported, reason: s.reason }))
      .catch(() => live && setState({ can: false, reason: "This app can't hear a call." }));
    return () => {
      live = false;
    };
  }, [audio]);
  return state;
}

/**
 * Learn → Practice call: practise an interview with a friend over a
 * WhatsApp or Teams call. Setup (a prep, headphones, telling your partner,
 * Start) beside the past calls. Feedback on your own answers only, after
 * you've answered.
 */
export function PracticeCallList() {
  const [initialPrepId] = useState(() => takeCallPrep() ?? undefined);
  const calls = usePracticeCalls();
  const hear = useCanHearCall();

  return (
    <div>
      <PageHeader
        eyebrow="Grow"
        title="Practice call"
        subtitle="Practise an interview with a friend over WhatsApp or Teams. Offerpath hears the call: your friend through the computer's sound, you through the microphone. After you answer each question, it shows how your answer did. After the call, a full review."
      />
      {hear.can === false ? (
        <Alert status="info" title="Listening isn't available here" className="mb4">
          {hear.reason} You can still read your past calls here.
        </Alert>
      ) : null}
      <div className="live-layout">
        {hear.can === false ? (
          <Panel title="How it works">
            <HowItWorks />
          </Panel>
        ) : (
          <NewCall initialPrepId={initialPrepId} canHear={hear.can === true} />
        )}
        <Panel title="Past calls">
          {calls.isLoading ? (
            <Spinner label="Loading your calls" />
          ) : calls.error ? (
            <Alert
              status="error"
              title="Your calls did not load"
              actions={
                <Button size="sm" onClick={() => void calls.refetch()}>
                  Try again
                </Button>
              }
            >
              {callErrorMessage(calls.error)}
            </Alert>
          ) : (calls.data ?? []).length === 0 ? (
            <div className="t-small">
              No practice calls yet. Start one before your friend calls; each question and your
              answer are kept here for review.
            </div>
          ) : (
            <ul className="live-list" aria-label="Past calls">
              {(calls.data ?? []).map((c) => (
                <CallRow key={c.id} call={c} />
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

function HowItWorks() {
  return (
    <ul className="col g2 t-small" style={{ margin: 0, paddingLeft: 18 }}>
      <li>Your friend asks questions on a WhatsApp or Teams call; you answer.</li>
      <li>
        After each of your answers, you see it written down, a score, line-by-line fixes and a
        stronger answer.
      </li>
      <li>Nothing is shown for a question until you have answered it.</li>
      <li>After the call: every question, your answers, your average and your weakest topics.</li>
    </ul>
  );
}

function CallRow({ call }: { call: PracticeCallSummary }) {
  return (
    <li>
      <div className="live-row">
        <LearnLink to={learnPaths.practiceCall(call.id)} className="live-row-main">
          <div className="row items-center g2">
            <span className="t-h4 truncate">{call.title}</span>
            <CallStatusBadge status={call.status} />
          </div>
          <div className="t-caption mt1">
            {formatWhen(call.startedAt)} · {call.answered}/{call.questions} answered
            {call.averageScore !== null ? ` · average ${formatScore(call.averageScore)}` : ''}
          </div>
        </LearnLink>
        <Icon name="chevronRight" size={16} />
      </div>
    </li>
  );
}

/**
 * The Practice hub's "Monitor a WhatsApp or Teams call": the setup with the
 * hub's prep. Where this app can't hear a call, it says why.
 */
export function PracticeCallSetup({ prepId }: { prepId: string | null }) {
  const hear = useCanHearCall();
  if (hear.can === false) {
    return (
      <Alert status="info" title="Listening isn't available here">
        {hear.reason}
      </Alert>
    );
  }
  return <NewCall initialPrepId={prepId ?? undefined} fixedPrep canHear={hear.can === true} />;
}

/** Setup: a prep (optional), headphones, telling your partner, Start. */
function NewCall({
  initialPrepId,
  canHear,
  fixedPrep = false,
}: {
  initialPrepId?: string;
  canHear: boolean;
  /** The prep comes from the Practice hub's picker. */
  fixedPrep?: boolean;
}) {
  const ready = usePracticeCallReady();
  const preps = useInterviewPreps();
  const start = useStartPracticeCall();
  const navigate = useLearnNavigate();
  const [chosenPrepId, setPrepId] = useState(initialPrepId ?? '');
  const prepId = fixedPrep ? (initialPrepId ?? '') : chosenPrepId;
  const [title, setTitle] = useState('');
  const notReady = ready.data !== undefined && !ready.data.ready;
  const readyPreps = (preps.data ?? []).filter((p) => p.status === 'READY');

  return (
    <Panel title="New practice call">
      {notReady ? <CallNeedsOpenAiKey reason={ready.data?.reason} /> : null}
      <form
        className="col g3"
        onSubmit={(e) => {
          e.preventDefault();
          start.mutate(
            { prepId: prepId || null, title },
            {
              onSuccess: (view) => {
                markCallAutoStart(view.id);
                navigate(learnPaths.practiceCall(view.id));
              },
            },
          );
        }}
      >
        {fixedPrep ? null : (
          <Field
            label="Interview prep (optional)"
            hint="Its job description and your CV guide the feedback."
          >
            <Select
              value={prepId}
              onChange={(e) => setPrepId(e.target.value)}
              aria-label="Interview prep"
            >
              <option value="">No prep</option>
              {readyPreps.map((p) => (
                <option key={p.id} value={p.id}>
                  {[p.role, p.company].filter(Boolean).join(' at ') || 'Interview prep'}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Title (optional)">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Practice call"
          />
        </Field>
        <Alert status="warning" title="Wear headphones">
          {HEADPHONES_NOTE}
        </Alert>
        <Alert status="info" title="Before you start">
          {CONSENT_REMINDER} Offerpath shows feedback only after you answer, never an answer before
          you speak. It's for practice with a friend, never for a real interview.
        </Alert>
        {start.error ? <Alert status="error">{callErrorMessage(start.error)}</Alert> : null}
        <div>
          <Button
            type="submit"
            variant="primary"
            icon="play"
            loading={start.isPending}
            disabled={!canHear || notReady || ready.isLoading}
          >
            Start
          </Button>
        </div>
      </form>
    </Panel>
  );
}
