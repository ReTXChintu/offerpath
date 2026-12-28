import {
  Badge,
  Button,
  CardList,
  CountBadge,
  EmptyState,
  Input,
  Kbd,
  MatchChip,
  ProgressBar,
  SidePanel,
  SurfaceNotice,
  Textarea,
  toast,
  type CardListAction,
} from '@offerpath/ui';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useAppName, useHuntNavigator } from '../client';
import { ErrorBanner, Loading } from '../components/common';
import { QuestionField } from '../components/QuestionField';
import { Receipt } from '../components/Receipt';
import { timeAgo } from '../logic';
import {
  useAnswerQuestions,
  useAnswers,
  useApplication,
  useApplications,
  useAgentStatus,
  useApproveApplication,
  useRejectApplication,
  useSettings,
  useUpdateCoverLetter,
} from '../queries';
import type {
  Application,
  ApplicationDetail,
  JobAnalysis,
  ApplicationEmail,
  ApplicationListItem,
  ApplicationStatus,
} from '../types';
import { applicationEmailProblem } from './ApplicationReview';

/** What waits in the queue: a yes to give, or a new form question to answer. */
export const QUEUE_STATUSES: ApplicationStatus[] = ['READY_FOR_REVIEW', 'WAITING_FOR_USER'];

/** Decided: shown under "Done today" with their receipt. */
const DONE_STATUSES: ApplicationStatus[] = [
  'APPROVED',
  'APPLYING',
  'APPLIED',
  'INTERVIEW',
  'OFFER',
  'REJECTED',
];

const DONE_LABEL: Partial<Record<ApplicationStatus, string>> = {
  APPROVED: 'approved',
  APPLYING: 'applying',
  APPLIED: 'applied',
  INTERVIEW: 'applied',
  OFFER: 'applied',
  REJECTED: 'rejected',
};

/**
 * Synced records can miss empty lists (older desktops): fill them so the
 * card never trips on one.
 */
export function complete<T extends { application: Application; analysis: JobAnalysis | null }>(
  item: T,
): T {
  const a = item.application;
  const an = item.analysis;
  return {
    ...item,
    application: {
      ...a,
      answers: a.answers ?? [],
      pendingQuestions: a.pendingQuestions ?? [],
      statusHistory: a.statusHistory ?? [],
      potentialIssues: a.potentialIssues ?? [],
    },
    analysis: an
      ? {
          ...an,
          matchedSkills: an.matchedSkills ?? [],
          missingSkills: an.missingSkills ?? [],
          concerns: an.concerns ?? [],
        }
      : null,
  };
}

/** One application's detail, its lists filled (see `complete`). */
function useCompleteApplication(id: string) {
  const query = useApplication(id);
  const data = useMemo(() => (query.data ? complete(query.data) : undefined), [query.data]);
  return { ...query, data } as typeof query;
}

/** The queue's order: new questions first (a run waits on them), then by match. */
export function queueItems(items: ApplicationListItem[]): ApplicationListItem[] {
  return items
    .filter((i) => QUEUE_STATUSES.includes(i.application.status))
    .sort((a, b) => {
      const wa = a.application.status === 'WAITING_FOR_USER' ? 0 : 1;
      const wb = b.application.status === 'WAITING_FOR_USER' ? 0 : 1;
      if (wa !== wb) return wa - wb;
      return (b.analysis?.matchScore ?? 0) - (a.analysis?.matchScore ?? 0);
    });
}

const sameDay = (iso: string | null | undefined, now: Date) => {
  if (!iso) return false;
  const d = new Date(iso);
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
};

type Decision = 'approve' | 'reject' | 'continue';

/**
 * Hunt → Review queue (change 2): one card shows everything that will be
 * sent (why it matches, the CV and cover letter, every form answer and, for
 * an email application, the exact email). A approves, E edits, R rejects,
 * **strictly one at a time**: while a decision is in flight (its few seconds
 * to undo, then the core's command) nothing else can be decided. A new form
 * question is answered here once and saved to the answers for next time.
 *
 * Approving goes only through the core's `approve_application` (with
 * `applyNow`), rejecting through `reject_application`, answers through
 * `answer_application_questions`: the same commands as before, so the Rust
 * core's approval gating decides everything. On the web the page is a remote
 * control: each of those is a request the desktop runs.
 */
export function ReviewQueuePage({
  surface = 'desktop',
  aside,
  undoMs = 4000,
}: {
  surface?: 'desktop' | 'web';
  /** Extra panels at the top of the side column (the web's agent controls). */
  aside?: ReactNode;
  /** How long A or R can be undone before the command runs. */
  undoMs?: number;
}) {
  const apps = useApplications();
  const nav = useHuntNavigator();
  const appName = useAppName();
  const approve = useApproveApplication();
  const reject = useRejectApplication();
  const answer = useAnswerQuestions();

  const [selected, setSelected] = useState<string | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState<{ id: string; kind: Decision } | null>(null);
  const pendingRef = useRef(false);
  // What the card for the selected application currently says it would send.
  const draft = useRef<{
    id: string;
    email: ApplicationEmail | null;
    byEmail: boolean;
    answers: Record<string, string>;
  } | null>(null);
  const [blocked, setBlocked] = useState<Record<string, string | null>>({});

  const all = useMemo(() => (apps.data ?? []).map(complete), [apps.data]);
  const queue = useMemo(() => queueItems(all), [all]);
  const now = new Date();
  const done = all
    .filter(
      (i) => DONE_STATUSES.includes(i.application.status) && sameDay(i.application.updatedAt, now),
    )
    .sort((a, b) => b.application.updatedAt.localeCompare(a.application.updatedAt));
  const stepsForYou = all.filter((i) => i.application.status === 'MANUAL_ACTION_REQUIRED');

  const keys = queue.map((i) => i.application.id);
  const current = selected && keys.includes(selected) ? selected : (keys[0] ?? null);
  const currentItem = queue.find((i) => i.application.id === current) ?? null;

  const select = useCallback((id: string) => {
    setSelected(id);
    setReceiptId(null);
    setEditing(false);
  }, []);

  /** The next card after `id` (or the one before it at the end). */
  const nextAfter = useCallback(
    (id: string) => {
      const i = keys.indexOf(id);
      return keys[i + 1] ?? keys[i - 1] ?? null;
    },
    [keys],
  );

  const settle = useRef<(() => void) | null>(null);
  // Leaving the page mid-undo still carries out what was decided.
  useEffect(() => () => settle.current?.(), []);

  /**
   * One decision at a time: A and R wait `undoMs` with Undo in a toast, then
   * run the core's command. Resolves when it ran or was undone.
   */
  const decide = useCallback(
    async (kind: Decision, item: ApplicationListItem, run: () => Promise<unknown>) => {
      if (pendingRef.current) return;
      pendingRef.current = true;
      const id = item.application.id;
      setPending({ id, kind });
      try {
        let go = true;
        if (kind !== 'continue' && undoMs > 0) {
          go = await new Promise<boolean>((resolve) => {
            const timer = setTimeout(() => {
              settle.current = null;
              resolve(true);
            }, undoMs);
            settle.current = () => {
              clearTimeout(timer);
              settle.current = null;
              resolve(true);
            };
            const toastId = toast.show({
              type: kind === 'approve' ? 'info' : 'warning',
              title:
                kind === 'approve'
                  ? `Approving ${item.job.company}`
                  : `Rejecting ${item.job.company}`,
              description:
                kind === 'approve'
                  ? `${appName} applies when the undo time is over.`
                  : 'It leaves the queue when the undo time is over.',
              duration: undoMs,
              action: {
                label: 'Undo',
                onClick: () => {
                  clearTimeout(timer);
                  settle.current = null;
                  toast.dismiss(toastId);
                  resolve(false);
                },
              },
            });
          });
        }
        if (!go) {
          toast.show({ type: 'info', title: `${item.job.company} stays in the queue` });
          return;
        }
        const next = nextAfter(id);
        await run();
        setEditing(false);
        // On to the next card; with none left, this one's receipt.
        if (next) setSelected(next);
        else setReceiptId(id);
      } catch {
        // The page's error banner says what went wrong (an offline desktop…);
        // the card stays for another try.
      } finally {
        pendingRef.current = false;
        setPending(null);
      }
    },
    [appName, nextAfter, undoMs],
  );

  const approveOrContinue = useCallback(
    (item: ApplicationListItem) => {
      const d = draft.current?.id === item.application.id ? draft.current : null;
      if (blocked[item.application.id]) return;
      if (item.application.status === 'WAITING_FOR_USER') {
        const answers = item.application.pendingQuestions
          .map((q) => ({
            question: q.question,
            answer: (d?.answers[q.id] ?? '').trim(),
            source: 'USER' as const,
          }))
          .filter((a) => a.answer);
        return decide('continue', item, () =>
          answer.mutateAsync({ id: item.application.id, answers, saveForReuse: true }),
        );
      }
      if (item.application.status !== 'READY_FOR_REVIEW') return;
      return decide('approve', item, () =>
        approve.mutateAsync({
          id: item.application.id,
          applyNow: true,
          ...(d?.byEmail && d.email ? { email: d.email } : {}),
        }),
      );
    },
    [answer, approve, blocked, decide],
  );

  const rejectItem = useCallback(
    (item: ApplicationListItem) =>
      decide('reject', item, () =>
        reject.mutateAsync({ id: item.application.id, reason: 'Rejected in the review queue' }),
      ),
    [decide, reject],
  );

  const actions: CardListAction<ApplicationListItem>[] = [
    {
      key: 'a',
      label: 'Approve',
      variant: 'primary',
      run: approveOrContinue,
      disabled: (item) => !!blocked[item.application.id],
    },
    { key: 'e', label: 'Edit', run: () => setEditing((e) => !e) },
    { key: 'r', label: 'Reject', variant: 'danger', run: rejectItem },
  ];

  const waiting = queue.length;
  const receiptItem = receiptId ? all.find((i) => i.application.id === receiptId) : null;

  return (
    <div className="col g4">
      <header className="row justify-between items-end g4 wrap">
        <div style={{ minWidth: 0 }}>
          <div className="page-eyebrow">Hunt</div>
          <h1 className="t-h1" style={{ margin: 0 }}>
            Review queue
          </h1>
          <div className="t-body page-subtitle">
            {surface === 'web'
              ? 'Approving here sends it to your desktop, which applies in your own Chrome.'
              : 'Everything that will be sent, one application at a time. Nothing is sent without your yes.'}
          </div>
        </div>
        <div className="row g2 items-center">
          {waiting > 0 ? (
            <CountBadge count={waiting} label={`${waiting} waiting`} />
          ) : (
            <Badge variant="success">All done</Badge>
          )}
          <Button size="sm" variant="ghost" onClick={() => nav.navigate({ to: 'applications' })}>
            All applications
          </Button>
        </div>
      </header>
      <ErrorBanner
        error={apps.error ?? approve.error ?? reject.error ?? answer.error}
        onRetry={() => void apps.refetch()}
      />

      <div
        className="grid g5"
        style={{
          gridTemplateColumns: 'minmax(260px, 320px) minmax(0, 1fr) minmax(240px, 300px)',
          alignItems: 'start',
        }}
      >
        <section aria-label="Queue" className="col g3" style={{ minWidth: 0 }}>
          <div className="t-small text-muted">
            Keys: <Kbd>A</Kbd> approve · <Kbd>E</Kbd> edit · <Kbd>R</Kbd> reject · <Kbd>J</Kbd>/
            <Kbd>K</Kbd> move
          </div>
          {apps.isLoading ? (
            <Loading label="Loading the queue" />
          ) : (
            <CardList
              global
              label="Applications waiting for you"
              items={queue}
              getKey={(i) => i.application.id}
              selectedKey={current}
              onSelectedChange={select}
              actions={actions}
              empty={
                <EmptyState
                  icon="checkCircle"
                  title="Nothing waits for you"
                  description="When the hunt prepares an application or a form asks something new, it waits here."
                />
              }
              renderItem={(item) => <QueueRow item={item} pending={pending} />}
            />
          )}
          {stepsForYou.length ? (
            <div className="col g1">
              <div className="t-eyebrow text-needs-you">A step for you</div>
              {stepsForYou.map((i) => (
                <button
                  key={i.application.id}
                  type="button"
                  className="link t-small"
                  style={{ textAlign: 'left', background: 'none', border: 0, padding: '4px 0' }}
                  onClick={() =>
                    nav.navigate({ to: 'application', applicationId: i.application.id })
                  }
                >
                  {i.job.company} · {i.application.failureReason ?? 'Finish it in Chrome'}
                </button>
              ))}
            </div>
          ) : null}
          <section className="col g1" aria-label="Done today">
            <div className="t-eyebrow">Done today</div>
            {done.length === 0 ? (
              <span className="t-caption">Nothing decided yet today.</span>
            ) : (
              done.map((i) => (
                <button
                  key={i.application.id}
                  type="button"
                  className="row justify-between g2 t-small"
                  aria-pressed={receiptId === i.application.id}
                  style={{
                    textAlign: 'left',
                    background: receiptId === i.application.id ? 'var(--surface-2)' : 'none',
                    border: 0,
                    borderRadius: 'var(--r-sm)',
                    padding: '6px 8px',
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                  }}
                  onClick={() => setReceiptId(i.application.id)}
                >
                  <span style={{ minWidth: 0 }}>
                    {i.job.company} · {i.job.title}
                  </span>
                  <span
                    style={{
                      color:
                        i.application.status === 'REJECTED'
                          ? 'var(--text-muted)'
                          : 'var(--success)',
                    }}
                  >
                    {DONE_LABEL[i.application.status]}
                  </span>
                </button>
              ))
            )}
          </section>
        </section>

        <main style={{ minWidth: 0 }}>
          {receiptItem ? (
            <ReceiptView
              id={receiptItem.application.id}
              surface={surface}
              onBack={currentItem ? () => setReceiptId(null) : undefined}
            />
          ) : currentItem ? (
            <QueueCard
              key={currentItem.application.id}
              item={currentItem}
              surface={surface}
              editing={editing}
              onEditingChange={setEditing}
              pending={pending}
              onApprove={() => void approveOrContinue(currentItem)}
              onReject={() => void rejectItem(currentItem)}
              onDraft={(d) => {
                draft.current = d;
              }}
              onBlocked={(reason) =>
                setBlocked((b) =>
                  b[currentItem.application.id] === reason
                    ? b
                    : { ...b, [currentItem.application.id]: reason },
                )
              }
            />
          ) : apps.isLoading ? null : (
            <EmptyState
              icon="inbox"
              title="The queue is empty"
              description="Start a hunt, or open Done today on the left to see a receipt."
            />
          )}
        </main>

        <aside className="col g4" style={{ minWidth: 0 }}>
          {aside}
          <RulesPanel surface={surface} all={all} />
          <SidePanel title="After you approve">
            <ol
              className="t-small text-muted"
              style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}
            >
              <li>Chrome opens the form on your desktop</li>
              <li>{appName} fills it with what you see here</li>
              <li>It stops if the form asks something new</li>
              <li>You get a receipt with a screenshot</li>
            </ol>
          </SidePanel>
        </aside>
      </div>
    </div>
  );
}

function QueueRow({
  item,
  pending,
}: {
  item: ApplicationListItem;
  pending: { id: string; kind: Decision } | null;
}) {
  const { application, job, analysis } = item;
  const questions = application.pendingQuestions.length;
  const isPending = pending?.id === application.id;
  return (
    <div className="col g1" style={{ minWidth: 0 }}>
      <div className="row justify-between items-center g2">
        <strong className="t-small" style={{ color: 'var(--text-primary)' }}>
          {job.title}
        </strong>
        {analysis ? <MatchChip value={analysis.matchScore} /> : null}
      </div>
      <span className="t-caption">
        {job.company}
        {job.location ? ` · ${job.location}` : ''}
      </span>
      <span
        className="t-caption"
        style={{
          color: isPending
            ? 'var(--info)'
            : questions > 0
              ? 'var(--needs-you-text)'
              : 'var(--success)',
        }}
      >
        {isPending
          ? pending.kind === 'approve'
            ? 'Approving…'
            : pending.kind === 'reject'
              ? 'Rejecting…'
              : 'Sending your answers…'
          : questions > 0
            ? `${questions} new form ${questions === 1 ? 'question needs' : 'questions need'} you`
            : job.applyEmail
              ? 'Email ready to approve'
              : 'Ready to approve'}
      </span>
    </div>
  );
}

/** The selected application: everything that will be sent. */
function QueueCard({
  item,
  surface,
  editing,
  onEditingChange,
  pending,
  onApprove,
  onReject,
  onDraft,
  onBlocked,
}: {
  item: ApplicationListItem;
  surface: 'desktop' | 'web';
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  pending: { id: string; kind: Decision } | null;
  onApprove: () => void;
  onReject: () => void;
  onDraft: (d: {
    id: string;
    email: ApplicationEmail | null;
    byEmail: boolean;
    answers: Record<string, string>;
  }) => void;
  onBlocked: (reason: string | null) => void;
}) {
  const id = item.application.id;
  const detail = useCompleteApplication(id);
  const nav = useHuntNavigator();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [emailDraft, setEmailDraft] = useState<ApplicationEmail | null>(null);
  const [emailEdited, setEmailEdited] = useState(false);

  const shownEmail = detail.data?.email ?? null;
  useEffect(() => {
    if (!emailEdited) setEmailDraft(shownEmail);
  }, [shownEmail?.to, shownEmail?.subject, shownEmail?.body, emailEdited]);

  const application = detail.data?.application ?? item.application;
  const job = detail.data?.job ?? item.job;
  const byEmail = !!job.applyEmail;
  const waiting = application.status === 'WAITING_FOR_USER';
  const missing = application.pendingQuestions.filter(
    (q) => q.required && !(answers[q.id] ?? '').trim(),
  );
  const blockReason = waiting
    ? missing.length
      ? 'Answer the new question first.'
      : null
    : byEmail
      ? applicationEmailProblem(emailDraft)
      : null;

  useEffect(() => {
    onDraft({ id, email: emailDraft, byEmail, answers });
  });
  useEffect(() => {
    onBlocked(blockReason);
  }, [blockReason]);

  if (detail.isLoading) return <Loading label="Loading what will be sent" />;
  if (detail.error || !detail.data)
    return (
      <ErrorBanner
        error={detail.error ?? 'Application not found'}
        onRetry={() => void detail.refetch()}
      />
    );

  const busy = !!pending;
  const thisPending = pending?.id === id;
  const approveLabel = waiting
    ? 'Save answers and continue'
    : byEmail
      ? 'Approve and send the email'
      : 'Approve and apply';

  return (
    <article className="col g4" aria-label={`${job.title} at ${job.company}`}>
      <div className="row justify-between items-start g4 wrap">
        <div style={{ minWidth: 0 }}>
          <div className="t-small text-muted">
            {[job.company, job.location, job.remote, job.salary].filter(Boolean).join(' · ')}
          </div>
          <h2 className="t-h2" style={{ margin: '4px 0 0' }}>
            {job.title}
          </h2>
        </div>
        <div className="row g2 wrap">
          <Button
            variant="danger"
            disabled={busy}
            loading={thisPending && pending?.kind === 'reject'}
            onClick={onReject}
            aria-keyshortcuts="R"
          >
            Reject <Kbd>R</Kbd>
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => onEditingChange(!editing)}
            aria-keyshortcuts="E"
            aria-pressed={editing}
          >
            {editing ? 'Done editing' : 'Edit'} <Kbd>E</Kbd>
          </Button>
          <Button
            variant="primary"
            disabled={busy || !!blockReason}
            loading={thisPending && pending?.kind !== 'reject'}
            onClick={onApprove}
            aria-keyshortcuts="A"
            title={blockReason ?? undefined}
          >
            {approveLabel} <Kbd>A</Kbd>
          </Button>
        </div>
      </div>
      {blockReason && !waiting ? (
        <span className="t-caption text-danger" role="alert">
          {blockReason}
        </span>
      ) : null}

      {waiting ? (
        <NewQuestions
          detail={detail.data}
          answers={answers}
          onChange={(qid, v) => setAnswers((a) => ({ ...a, [qid]: v }))}
        />
      ) : null}

      <WhyItMatches detail={detail.data} />

      <div
        className="grid g4"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}
      >
        <CvPanel
          detail={detail.data}
          surface={surface}
          onEditCv={() => nav.navigate({ to: 'application', applicationId: id })}
        />
        <CoverLetterPanel detail={detail.data} surface={surface} editing={editing} />
      </div>

      {byEmail ? (
        <EmailPanel
          email={emailDraft}
          editing={editing}
          edited={emailEdited}
          resumeFile={detail.data.resume?.pdfPath?.split(/[\\/]/).pop() ?? null}
          onChange={(patch) => {
            setEmailEdited(true);
            setEmailDraft((e) => ({ ...(e ?? { to: '', subject: '', body: '' }), ...patch }));
          }}
          onUndo={() => {
            setEmailEdited(false);
            setEmailDraft(shownEmail);
          }}
        />
      ) : null}

      <FormAnswers detail={detail.data} />
    </article>
  );
}

function WhyItMatches({ detail }: { detail: ApplicationDetail }) {
  const { analysis, application } = detail;
  if (!analysis)
    return (
      <SidePanel title="Why it matches">
        <p className="t-small text-muted" style={{ margin: 0 }}>
          Not analysed yet.
        </p>
      </SidePanel>
    );
  const lines: { tone: 'good' | 'partly'; text: string }[] = [];
  if (analysis.matchedSkills.length)
    lines.push({
      tone: 'good',
      text: `${analysis.matchedSkills.slice(0, 6).join(', ')}: in your CV`,
    });
  lines.push(
    analysis.requiredExperienceMet
      ? { tone: 'good', text: 'The experience it asks for, you have' }
      : { tone: 'partly', text: 'Asks for more experience than your records show' },
  );
  lines.push(
    analysis.locationMatch
      ? { tone: 'good', text: 'The location is on your list' }
      : { tone: 'partly', text: 'Outside your locations' },
  );
  for (const s of analysis.missingSkills.slice(0, 4))
    lines.push({ tone: 'partly', text: `Asks for ${s}: not in your CV` });
  for (const c of [...analysis.concerns, ...application.potentialIssues].slice(0, 3))
    lines.push({ tone: 'partly', text: c });
  return (
    <section
      aria-label="Why it matches"
      className="card"
      style={{
        display: 'grid',
        gridTemplateColumns: '96px minmax(0, 1fr)',
        gap: 18,
        alignItems: 'center',
      }}
    >
      <div
        aria-label={`Match ${analysis.matchScore} of 100`}
        style={{
          width: 88,
          height: 88,
          borderRadius: 999,
          border: '6px solid var(--primary)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <strong className="t-metric">{Math.round(analysis.matchScore)}</strong>
        <span className="t-caption">match</span>
      </div>
      <ul
        className="t-small"
        style={{
          margin: 0,
          padding: 0,
          listStyle: 'none',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '8px 20px',
        }}
      >
        {lines.map((l, i) => (
          <li key={i}>
            <span
              aria-label={l.tone === 'good' ? 'Yes' : 'Partly'}
              style={{
                color: l.tone === 'good' ? 'var(--success)' : 'var(--warning)',
                fontWeight: 700,
                marginRight: 6,
              }}
            >
              {l.tone === 'good' ? '✓' : '~'}
            </span>
            {l.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

function CvPanel({
  detail,
  surface,
  onEditCv,
}: {
  detail: ApplicationDetail;
  surface: 'desktop' | 'web';
  onEditCv: () => void;
}) {
  const { resume } = detail;
  const v = resume?.validation;
  return (
    <SidePanel
      title="CV that will be sent"
      action={
        surface === 'desktop' && resume ? (
          <Button size="xs" variant="ghost" icon="pencil" onClick={onEditCv}>
            Edit the CV
          </Button>
        ) : null
      }
    >
      {resume ? (
        <div className="col g2">
          <div className="t-small" style={{ color: 'var(--text-primary)' }}>
            {resume.label} · v{resume.version}
            {resume.userEdited ? ' · edited by you' : ''}
          </div>
          {v ? (
            <div className="t-caption">
              Keywords covered {v.keywordCoverage}% ·{' '}
              {v.unsupportedClaims.length
                ? `${v.unsupportedClaims.length} statement${v.unsupportedClaims.length === 1 ? '' : 's'} to check`
                : 'nothing made up'}
            </div>
          ) : null}
          {v?.unsupportedClaims.length ? (
            <ul className="t-caption text-warning" style={{ margin: 0, paddingLeft: 18 }}>
              {v.unsupportedClaims.slice(0, 3).map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          ) : null}
          {surface === 'web' ? (
            <SurfaceNotice kind="desktop" compact title="Edit the CV on your desktop" />
          ) : null}
        </div>
      ) : (
        <p className="t-small text-muted" style={{ margin: 0 }}>
          No CV made yet.
        </p>
      )}
    </SidePanel>
  );
}

function CoverLetterPanel({
  detail,
  surface,
  editing,
}: {
  detail: ApplicationDetail;
  surface: 'desktop' | 'web';
  editing: boolean;
}) {
  const { coverLetter } = detail;
  const update = useUpdateCoverLetter();
  const [text, setText] = useState(coverLetter?.text ?? '');
  useEffect(() => setText(coverLetter?.text ?? ''), [coverLetter?.text]);
  const words = coverLetter?.text.trim() ? coverLetter.text.trim().split(/\s+/).length : 0;
  return (
    <SidePanel
      title="Cover letter"
      action={coverLetter ? <span className="t-caption">{words} words</span> : null}
    >
      {!coverLetter ? (
        <p className="t-small text-muted" style={{ margin: 0 }}>
          None for this one.
        </p>
      ) : editing && surface === 'desktop' ? (
        <div className="col g2">
          <Textarea
            aria-label="Cover letter"
            rows={10}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="row justify-end g2">
            <Button
              size="sm"
              variant="primary"
              loading={update.isPending}
              disabled={text.trim() === coverLetter.text.trim()}
              onClick={() => update.mutate({ id: coverLetter.id, text })}
            >
              Save the cover letter
            </Button>
          </div>
          <ErrorBanner error={update.error} />
        </div>
      ) : (
        <div className="col g2">
          <div
            className="t-small selectable pre-wrap scroll-y"
            style={{ color: 'var(--text-body)', lineHeight: 1.6, maxHeight: 220 }}
          >
            {coverLetter.text}
          </div>
          {editing && surface === 'web' ? (
            <SurfaceNotice kind="desktop" compact title="Edit the cover letter on your desktop" />
          ) : null}
        </div>
      )}
    </SidePanel>
  );
}

function EmailPanel({
  email,
  editing,
  edited,
  resumeFile,
  onChange,
  onUndo,
}: {
  email: ApplicationEmail | null;
  editing: boolean;
  edited: boolean;
  resumeFile: string | null;
  onChange: (patch: Partial<ApplicationEmail>) => void;
  onUndo: () => void;
}) {
  return (
    <SidePanel
      title="The email that will be sent"
      eyebrow="Exactly this, from your Gmail"
      action={
        edited ? (
          <Button size="xs" variant="ghost" icon="refresh" onClick={onUndo}>
            Undo my edits
          </Button>
        ) : null
      }
    >
      {!email ? (
        <p className="t-small text-muted" style={{ margin: 0 }}>
          The email is still being prepared. It shows here when your desktop has it.
        </p>
      ) : (
        <div className="col g2">
          <Input
            aria-label="To"
            value={email.to}
            readOnly={!editing}
            onChange={(e) => onChange({ to: e.target.value })}
          />
          <Input
            aria-label="Subject"
            value={email.subject}
            readOnly={!editing}
            onChange={(e) => onChange({ subject: e.target.value })}
          />
          <Textarea
            aria-label="Message"
            rows={editing ? 12 : 8}
            value={email.body}
            readOnly={!editing}
            onChange={(e) => onChange({ body: e.target.value })}
          />
          <span className="t-caption">
            Attached: {resumeFile ?? 'the CV for this application'}
            {editing ? '' : ' · Press E to edit'}
          </span>
        </div>
      )}
    </SidePanel>
  );
}

/** A new form question: asked once, saved to the answers for next time. */
function NewQuestions({
  detail,
  answers,
  onChange,
}: {
  detail: ApplicationDetail;
  answers: Record<string, string>;
  onChange: (id: string, value: string) => void;
}) {
  const { application } = detail;
  return (
    <SidePanel
      eyebrow="Needs you"
      eyebrowTone="needs-you"
      tone="focus"
      title={
        application.pendingQuestions.length === 1
          ? 'The form asks something new'
          : `The form asks ${application.pendingQuestions.length} new things`
      }
    >
      <p className="t-small text-muted" style={{ margin: 0 }}>
        {application.failureReason ??
          'Answer once: it is saved to your answers and used next time, without asking.'}
      </p>
      <div className="col g3">
        {application.pendingQuestions.map((q) => (
          <QuestionField
            key={q.id}
            q={q}
            value={answers[q.id] ?? ''}
            onChange={(v) => onChange(q.id, v)}
          />
        ))}
      </div>
      <span className="t-caption">Saved to your answers for next time.</span>
    </SidePanel>
  );
}

/** Every form answer: on this form so far, and the saved ones the run uses. */
function FormAnswers({ detail }: { detail: ApplicationDetail }) {
  const saved = useAnswers();
  const { application } = detail;
  const onForm = application.answers;
  const known = new Set(onForm.map((a) => a.question.trim().toLowerCase()));
  const fromSaved = (saved.data ?? []).filter((a) => !known.has(a.question.trim().toLowerCase()));
  const pendingCount = application.pendingQuestions.length;
  return (
    <section aria-label="Form answers" className="col g2">
      <div className="row justify-between items-baseline g2 wrap">
        <strong className="t-h3">
          Form answers
          {pendingCount ? ` · ${pendingCount} need${pendingCount === 1 ? 's' : ''} you` : ''}
        </strong>
        <span className="t-caption">
          The form's own questions are known once Chrome opens it; anything new stops and asks you
          here.
        </span>
      </div>
      <table className="table" style={{ width: '100%' }}>
        <thead>
          <tr>
            <th scope="col" style={{ width: '42%' }}>
              Question
            </th>
            <th scope="col">Answer</th>
            <th scope="col" style={{ width: '18%' }}>
              Source
            </th>
          </tr>
        </thead>
        <tbody>
          {onForm.map((a) => (
            <tr key={`f-${a.question}`}>
              <td>{a.question}</td>
              <td className="selectable">{a.answer}</td>
              <td className="text-muted">
                {a.source === 'USER'
                  ? 'you'
                  : a.source === 'PROFILE'
                    ? 'from your profile'
                    : a.source === 'SKIPPED'
                      ? 'skipped'
                      : 'saved'}
              </td>
            </tr>
          ))}
          {application.pendingQuestions.map((q) => (
            <tr key={`p-${q.id}`}>
              <td className="text-needs-you" style={{ fontWeight: 600 }}>
                {q.question}
              </td>
              <td className="text-muted">Answer it above</td>
              <td className="text-needs-you">needs you</td>
            </tr>
          ))}
          {fromSaved.map((a) => (
            <tr key={`s-${a.id}`}>
              <td>{a.question}</td>
              <td className="selectable">{a.answer}</td>
              <td className="text-muted">saved, used if asked</td>
            </tr>
          ))}
          {onForm.length + pendingCount + fromSaved.length === 0 ? (
            <tr>
              <td colSpan={3} className="text-muted">
                {saved.isError
                  ? 'Your saved answers are on your desktop; they show here when it is online.'
                  : 'No answers yet: the form is filled from your profile and CV.'}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </section>
  );
}

/** Auto-apply's rules, view only here: they change only in the desktop's Settings. */
function RulesPanel({ surface, all }: { surface: 'desktop' | 'web'; all: ApplicationListItem[] }) {
  const settings = useSettings();
  // The web has no settings call; the desktop reports its rules with its status.
  const status = useAgentStatus();
  const nav = useHuntNavigator();
  const s = settings.data;
  const reported = status.data?.autoApply;
  const now = new Date();
  const autoToday = all.filter((i) =>
    i.application.statusHistory.some(
      (h) => sameDay(h.at, now) && h.reason.toLowerCase().startsWith('auto-approved'),
    ),
  ).length;
  if (!s || surface === 'web')
    return (
      <SidePanel tone="dashed" title="Auto-apply rules · view only">
        <p className="t-small text-muted" style={{ margin: 0 }}>
          {reported
            ? reported.on
              ? `On: matches of ${reported.minScore} or more are approved by your desktop, up to ${reported.dailyCap} a day. It stops on new questions, and email applications always wait for you. `
              : 'Off: every application waits for your yes. '
            : s?.approvalMode === 'AUTO_ABOVE_SCORE'
              ? `Match ${s.autoApply.minScore}+ · up to ${s.autoApply.dailyCap} a day. `
              : ''}
          Auto-apply rules change only in the desktop app's Settings.
        </p>
        {surface === 'web' ? (
          <SurfaceNotice kind="desktop" compact title="Change them in the desktop app" />
        ) : null}
      </SidePanel>
    );
  const on = s.approvalMode === 'AUTO_ABOVE_SCORE';
  return (
    <SidePanel title="Auto-apply rules">
      <p className="t-small text-muted" style={{ margin: 0 }}>
        {on
          ? `Only match ${s.autoApply.minScore} or more · up to ${s.autoApply.dailyCap} a day · stops on any question it does not know. Email applications always wait for you.`
          : 'Off: every application waits here for your yes.'}
      </p>
      {on ? (
        <>
          <div className="row justify-between t-small">
            <span>Today</span>
            <span>
              {autoToday} of {s.autoApply.dailyCap}
            </span>
          </div>
          <ProgressBar
            thin
            pct={Math.min(100, (autoToday / Math.max(1, s.autoApply.dailyCap)) * 100)}
            label="Automatic approvals today"
          />
        </>
      ) : null}
      <Button size="xs" variant="ghost" onClick={() => nav.navigate({ to: 'settings' })}>
        Change in Settings
      </Button>
    </SidePanel>
  );
}

function ReceiptView({
  id,
  surface,
  onBack,
}: {
  id: string;
  surface: 'desktop' | 'web';
  onBack?: () => void;
}) {
  const detail = useCompleteApplication(id);
  const nav = useHuntNavigator();
  if (detail.isLoading) return <Loading label="Loading the receipt" />;
  if (detail.error || !detail.data)
    return <ErrorBanner error={detail.error ?? 'Application not found'} />;
  const { job, application } = detail.data;
  return (
    <div className="col g4">
      <div className="row justify-between items-start g3 wrap">
        <div style={{ minWidth: 0 }}>
          <div className="t-small text-muted">
            {job.company} · decided {timeAgo(application.updatedAt)}
          </div>
          <h2 className="t-h2" style={{ margin: '4px 0 0' }}>
            {job.title}
          </h2>
        </div>
        {onBack ? (
          <Button size="sm" variant="secondary" icon="arrowLeft" onClick={onBack}>
            Back to the queue
          </Button>
        ) : null}
      </div>
      <Receipt
        detail={detail.data}
        surface={surface}
        onOpen={() => nav.navigate({ to: 'application', applicationId: id })}
      />
    </div>
  );
}
