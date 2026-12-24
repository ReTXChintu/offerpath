import { Alert, Badge, Button, Card, ConfirmDialog, PageHeader, Panel } from '@offerpath/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore } from 'react';

import { Spinner } from '../../components/ui';
import { learnPaths, useLearnNavigate } from '../../context';
import {
  callErrorMessage,
  CONSENT_REMINDER,
  practiceCallKeys,
  takeCallAutoStart,
  useAddToPrep,
  useDeletePracticeCall,
  usePracticeCall,
  usePracticeCallApi,
  useWriteReview,
  type PracticeCallView,
  type PracticeExchange,
} from '../../lib/practice-call';
import { PracticeCallController, type FeedbackCard } from '../../lib/practice-call/controller';
import type { CallSide } from '../../lib/practice-call/turns';
import { formatWhen } from '../../lib/when';
import { formatScore } from '../interview-prep/shared';

import { usePracticeCallDeps } from './deps';
import { CallStatusBadge, GradeDetail, LevelMeter, ScoreBadge, YourAnswer } from './shared';

/**
 * One practice call: live while it's on (desktop), the review once it has
 * ended (desktop and web).
 */
export function PracticeCallPage({ callId }: { callId: string }) {
  const call = usePracticeCall(callId);
  const { audio } = usePracticeCallDeps();

  if (call.isLoading) return <Spinner label="Loading the call" />;
  if (call.error || !call.data) {
    return (
      <Alert status="error" title="This call did not load">
        {callErrorMessage(call.error)}
      </Alert>
    );
  }
  if (call.data.status === 'ACTIVE') {
    if (!audio) {
      return (
        <div>
          <PageHeader eyebrow="Practice call" title={call.data.title} />
          <Alert status="info" title="This call is on the desktop">
            Practice call listens in the Offerpath desktop app on Windows. Its review shows here
            once the call has ended there.
          </Alert>
        </div>
      );
    }
    return <LiveCall initial={call.data} />;
  }
  return <CallReview call={call.data} />;
}

// -- During the call ---------------------------------------------------------------

/**
 * The call's controller, made in an effect (React's development double
 * mount gets its own, disposed one). A new call starts listening at once;
 * deferred, so the double mount doesn't spend the flag on a discarded one.
 */
function useController(initial: PracticeCallView): PracticeCallController | null {
  const api = usePracticeCallApi();
  const deps = usePracticeCallDeps();
  const [controller, setController] = useState<PracticeCallController | null>(null);
  useEffect(() => {
    const c = new PracticeCallController({
      api,
      callId: initial.id,
      initial,
      audio: deps.audio!,
      connect: deps.connect,
    });
    setController(c);
    const timer = setTimeout(() => {
      if (takeCallAutoStart(initial.id)) void c.start();
    }, 0);
    return () => {
      clearTimeout(timer);
      void c.dispose();
    };
    // Made once per call: `initial` is only its first view.
  }, [api, deps, initial.id]);
  return controller;
}

function useWatch(c: PracticeCallController | null): void {
  useSyncExternalStore(c?.subscribe ?? noSubscribe, c?.getVersion ?? zero);
}

const noSubscribe = () => () => undefined;
const zero = () => 0;

function LiveCall({ initial }: { initial: PracticeCallView }) {
  const c = useController(initial);
  useWatch(c);
  if (!c) return <Spinner label="Getting ready" />;
  return <LiveCallView c={c} title={initial.title} />;
}

function LiveCallView({ c, title }: { c: PracticeCallController; title: string }) {
  const queryClient = useQueryClient();
  const navigate = useLearnNavigate();
  const [confirmEnd, setConfirmEnd] = useState(false);

  useEffect(() => {
    if (c.phase === 'ended' && c.view) {
      queryClient.setQueryData(practiceCallKeys.detail(c.callId), c.view);
      void queryClient.invalidateQueries({ queryKey: practiceCallKeys.list });
    }
  }, [c.phase, c.view, c.callId, queryClient]);

  const live = c.phase === 'live';
  const cards = c.cards;

  return (
    <div>
      <PageHeader
        eyebrow="Practice call"
        title={title}
        actions={
          <div className="row g2">
            <Button onClick={() => navigate(learnPaths.practiceCalls)}>All calls</Button>
          </div>
        }
      />
      <Alert status="info" className="mb4">
        {CONSENT_REMINDER}
      </Alert>
      {c.error ? (
        <Alert status="error" className="mb4">
          {c.error}
        </Alert>
      ) : null}
      {c.banner ? (
        <Alert
          status="warning"
          title="OpenAI says"
          className="mb4"
          actions={
            <Button size="sm" onClick={() => c.dismissBanner()}>
              Dismiss
            </Button>
          }
        >
          {c.banner}
        </Alert>
      ) : null}
      <div className="live-session">
        <div className="col g4">
          <Panel title="Listening">
            <div className="col g3">
              <div className="row items-center g2">
                {live ? (
                  <Badge variant="primary" size="sm" icon="mic">
                    Listening
                  </Badge>
                ) : (
                  <Badge variant="neutral" size="sm">
                    {phaseLabel(c.phase)}
                  </Badge>
                )}
                {c.reconnecting ? (
                  <span className="t-caption">Reconnecting {sideLabel(c.reconnecting)}…</span>
                ) : null}
              </div>
              <LevelMeter label="Friend" level={live ? c.levels.friend : 0} />
              <LevelMeter label="You" level={live ? c.levels.you : 0} />
              <div className="row g2">
                {c.phase === 'live' ? (
                  <Button icon="pause" onClick={() => void c.pause()}>
                    Pause
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    icon="play"
                    loading={c.phase === 'starting'}
                    disabled={c.phase === 'ending' || c.phase === 'ended'}
                    onClick={() => void c.start()}
                  >
                    {c.phase === 'paused' ? 'Go on' : 'Start'}
                  </Button>
                )}
                <Button
                  variant="danger"
                  icon="stop"
                  loading={c.phase === 'ending'}
                  disabled={c.phase === 'ended'}
                  onClick={() => setConfirmEnd(true)}
                >
                  End
                </Button>
              </div>
              <div className="t-caption">
                Keep your headphones on. Offerpath keeps listening while it's in the background.
              </div>
            </div>
          </Panel>
          <Panel title="Captions">
            <Captions c={c} side="friend" />
            <Captions c={c} side="you" />
          </Panel>
        </div>
        <Panel title="Your answers">
          {cards.length === 0 ? (
            <div className="t-small">
              After you answer a question, it shows here with a score and how to make it stronger.
              Nothing shows for a question until you've answered it.
            </div>
          ) : (
            <div className="col g3" aria-label="Feedback">
              {cards.map((card) => (
                <LiveFeedbackCard key={card.key} card={card} />
              ))}
            </div>
          )}
        </Panel>
      </div>
      <ConfirmDialog
        open={confirmEnd}
        onOpenChange={setConfirmEnd}
        title="End the call?"
        description="Offerpath stops listening, saves every question and writes your review."
        confirmLabel="End"
        onConfirm={() => {
          setConfirmEnd(false);
          void c.end();
        }}
      />
    </div>
  );
}

function phaseLabel(phase: PracticeCallController['phase']): string {
  switch (phase) {
    case 'starting':
      return 'Starting…';
    case 'paused':
      return 'Paused';
    case 'ending':
      return 'Saving your answers…';
    case 'ended':
      return 'Ended';
    default:
      return 'Not listening';
  }
}

const sideLabel = (side: CallSide) => (side === 'friend' ? 'Friend' : 'You');

function Captions({ c, side }: { c: PracticeCallController; side: CallSide }) {
  const lines = c.captions(side);
  return (
    <div className="live-captions mb2" aria-label={`${sideLabel(side)} captions`}>
      <div className="kv-label mb1">{sideLabel(side)}</div>
      {lines.length === 0 ? (
        <div className="t-caption">Nothing heard yet.</div>
      ) : (
        lines.map((l) => (
          <div key={l.id} className="t-small live-caption-text">
            {l.text || '…'}
          </div>
        ))
      )}
    </div>
  );
}

/** The user's own answer first, then the grade. */
function LiveFeedbackCard({ card }: { card: FeedbackCard }) {
  return (
    <Card>
      <div className="col g3">
        <div className="row items-center g2">
          <span className="t-h4" style={{ flex: 1, minWidth: 0 }}>
            {card.question}
          </span>
          {card.exchange ? <ScoreBadge score={card.exchange.score} /> : null}
        </div>
        <YourAnswer answer={card.answer} />
        {card.state === 'checking' ? (
          <div className="t-caption" role="status">
            Checking your answer…
          </div>
        ) : card.state === 'failed' ? (
          <div className="t-caption text-warning">
            {card.error ?? "Couldn't check this answer."} It will be checked in the review.
          </div>
        ) : card.state === 'saved' ? (
          <div className="t-caption">Saved. Its grade will be in the review.</div>
        ) : card.exchange ? (
          <GradeDetail exchange={card.exchange} />
        ) : null}
      </div>
    </Card>
  );
}

// -- After the call ------------------------------------------------------------------

function CallReview({ call }: { call: PracticeCallView }) {
  const navigate = useLearnNavigate();
  const writeReview = useWriteReview(call.id);
  const remove = useDeletePracticeCall();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { summary } = call;

  return (
    <div>
      <PageHeader
        eyebrow="Practice call · review"
        title={
          <span className="row items-center g2">
            {call.title} <CallStatusBadge status={call.status} />
          </span>
        }
        subtitle={`${formatWhen(call.startedAt)} · ${summary.answered} answered, ${summary.unanswered} not answered`}
        actions={
          <div className="row g2">
            <Button onClick={() => navigate(learnPaths.practiceCalls)}>All calls</Button>
            {call.prepId ? (
              <Button onClick={() => navigate(learnPaths.interviewPrep(call.prepId!))}>
                Open the prep
              </Button>
            ) : null}
            <Button variant="danger" icon="trash" onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          </div>
        }
      />
      {call.reviewPending ? (
        <Alert status="info" className="mb4">
          Writing your review: grades for short answers and stronger answers for the questions you
          didn't answer…
        </Alert>
      ) : call.reviewIncomplete ? (
        <Alert
          status="warning"
          className="mb4"
          actions={
            <Button size="sm" loading={writeReview.isPending} onClick={() => writeReview.mutate()}>
              Write the rest
            </Button>
          }
        >
          Some of the review isn't written yet (the AI wasn't available). Open Offerpath on your
          laptop, or add your OpenAI key, and write the rest.
        </Alert>
      ) : null}
      {writeReview.error ? (
        <Alert status="error" className="mb4">
          {callErrorMessage(writeReview.error)}
        </Alert>
      ) : null}
      <div className="live-layout">
        <Panel title="How it went">
          <div className="col g3">
            <div>
              <div className="kv-label">Average</div>
              <div className="t-h2">{formatScore(summary.averageScore)}</div>
            </div>
            <div>
              <div className="kv-label mb1">Weakest topics</div>
              {summary.weakestTopics.length === 0 ? (
                <div className="t-small">
                  {summary.averageScore === null ? 'No graded answers yet.' : 'None below 7/10.'}
                </div>
              ) : (
                <ul className="prep-points" aria-label="Weakest topics">
                  {summary.weakestTopics.map((t) => (
                    <li key={t.topic} className="t-small">
                      {t.topic} · {formatScore(t.averageScore)}
                      {t.questions > 1 ? ` over ${t.questions} questions` : ''}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Panel>
        <Panel title="Questions">
          {call.exchanges.length === 0 ? (
            <div className="t-small">No questions were heard on this call.</div>
          ) : (
            <div className="col g3">
              {call.exchanges.map((e) => (
                <ReviewCard key={e.id} call={call} exchange={e} />
              ))}
            </div>
          )}
        </Panel>
      </div>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this call?"
        description="Its questions, your answers and the review go. Questions you added to a prep stay there."
        confirmLabel="Delete"
        onConfirm={() => {
          setConfirmDelete(false);
          remove.mutate(call.id, { onSuccess: () => navigate(learnPaths.practiceCalls) });
        }}
      />
    </div>
  );
}

function ReviewCard({ call, exchange }: { call: PracticeCallView; exchange: PracticeExchange }) {
  const add = useAddToPrep(call.id);
  const unanswered = exchange.answer.trim().length === 0;
  return (
    <Card>
      <div className="col g3">
        <div className="row items-center g2">
          <span className="t-caption">Q{exchange.order + 1}</span>
          <span className="t-h4" style={{ flex: 1, minWidth: 0 }}>
            {exchange.question}
          </span>
          {exchange.topic ? (
            <Badge variant="neutral" size="sm">
              {exchange.topic}
            </Badge>
          ) : null}
          <ScoreBadge score={exchange.score} />
        </div>
        {unanswered ? (
          <>
            <div className="t-small">You didn't answer this.</div>
            {exchange.feedback?.keyPoints && exchange.feedback.keyPoints.length > 0 ? (
              <div>
                <div className="kv-label mb1">A strong answer covers</div>
                <ul className="prep-points">
                  {exchange.feedback.keyPoints.map((p) => (
                    <li key={p} className="t-small">
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {exchange.improvedAnswer ? (
              <details className="prep-improved">
                <summary className="kv-label">A stronger answer</summary>
                <p className="t-small" style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>
                  {exchange.improvedAnswer}
                </p>
              </details>
            ) : null}
          </>
        ) : (
          <>
            <YourAnswer answer={exchange.answer} />
            {exchange.score === null ? (
              <div className="t-caption">Not graded yet.</div>
            ) : (
              <GradeDetail exchange={exchange} />
            )}
          </>
        )}
        {call.prepId ? (
          <div className="row items-center g2">
            {exchange.prepQuestionId ? (
              <span className="t-caption">Added to the prep's practice questions.</span>
            ) : (
              <Button
                size="sm"
                icon="plus"
                loading={add.isPending && add.variables === exchange.id}
                onClick={() => add.mutate(exchange.id)}
              >
                Add to the prep
              </Button>
            )}
            {add.error && add.variables === exchange.id ? (
              <span className="t-caption text-error" role="alert">
                {callErrorMessage(add.error)}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
