import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  PageHeader,
  Panel,
  ProgressBar,
  Spinner as UiSpinner,
  Stat,
  type BadgeVariant,
} from '@offerpath/ui';
import { useState } from 'react';

import { describeError } from '../../components/AiOffline';
import { useAssistantScreen } from '../../components/OfferpathAssistant';
import { LearnFirst } from './LearnFirst';
import { Spinner } from '../../components/ui';
import { learnPaths, LearnLink, useLearnNavigate } from '../../context';
import {
  basicsPending,
  fitPending,
  useDeletePrep,
  useInterviewPrep,
  usePrepAiSource,
  useRegeneratePrep,
  useRewriteBasics,
  useRewriteFit,
  useStartMockInterview,
  useUpdatePrep,
  useWriteLessonQuestions,
  type CompanyKnown,
  type FitLevel,
  type MockInterviewSummary,
  type PrepFit,
  type PrepLesson,
  type PrepPlan,
  type PrepQuestionView,
  type PrepUpdate,
  type PrepView,
} from '../../lib/interview-prep';
import {
  countdown,
  formatDay,
  formatWhen,
  isoToLocalInputs,
  isPast,
  sameDay,
  startOfDay,
} from '../../lib/when';

import {
  cvDraftFrom,
  PrepFields,
  resumeFromDraft,
  validatePrepDraft,
  type PrepDraft,
  type PrepErrors,
} from './PrepCreate';
import { PractiseLiveButton } from '../live-practice/PractiseLiveButton';
import { PractiseOnCallButton } from '../practice-call/PractiseOnCallButton';

import { PrepQuestionCard } from './PrepQuestion';
import {
  AiSourceNotice,
  formatScore,
  generatedByLabel,
  kindLabel,
  MockStatusBadge,
  PrepStatusBadge,
  prepTitle,
  scoreVariant,
  stageLabel,
  VerdictBadge,
} from './shared';

/**
 * One interview's prep: while AI writes it, a progress state that polls;
 * then the plan (summary, focus areas, a day-by-day schedule) beside the
 * questions to practise, grouped by kind.
 */
export function PrepDetail({ prepId }: { prepId: string }) {
  const navigate = useLearnNavigate();
  const { data: prep, isLoading, error, refetch } = useInterviewPrep(prepId);
  const regenerate = useRegeneratePrep(prepId);
  const remove = useDeletePrep();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  if (isLoading) return <Spinner label="Loading the interview prep" />;
  if (!prep) {
    return (
      <div>
        <PageHeader title="Interview prep" />
        <Alert
          status="error"
          title="This prep did not load"
          actions={
            <>
              <Button size="sm" onClick={() => void refetch()}>
                Try again
              </Button>
              <Button size="sm" variant="ghost" onClick={() => navigate(learnPaths.interviewPreps)}>
                All preps
              </Button>
            </>
          }
        >
          {describeError(error)}
        </Alert>
      </div>
    );
  }

  const passed = isPast(prep.scheduledAt);
  const by = generatedByLabel(prep.generatedBy);

  return (
    <div>
      <PageHeader
        eyebrow="Interview prep"
        title={prepTitle(prep)}
        subtitle={
          <span className="row items-center g2 wrap">
            <span>{formatWhen(prep.scheduledAt)}</span>
            <Badge variant={passed ? 'neutral' : 'primary'} size="sm">
              {passed ? 'Passed' : countdown(prep.scheduledAt)}
            </Badge>
            <PrepStatusBadge status={prep.status} />
            {by && prep.status !== 'GENERATING' ? (
              <Badge variant="neutral" size="sm" icon="sparkles">
                {by}
              </Badge>
            ) : null}
            {prep.jdSource ? (
              <Badge variant="neutral" size="sm">
                {prep.jdSource === 'email'
                  ? 'Job description from the invite email'
                  : 'Job description from your application'}
              </Badge>
            ) : null}
          </span>
        }
        actions={
          <>
            <Button
              variant="ghost"
              icon="arrowLeft"
              onClick={() => navigate(learnPaths.interviewPreps)}
            >
              All preps
            </Button>
            {prep.status === 'READY' && prep.lessons.length > 0 ? (
              <Button
                onClick={() =>
                  document
                    .getElementById('learn-first')
                    ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
                }
              >
                Learn first · {prep.lessons.filter((l) => l.learnedAt).length}/{prep.lessons.length}
              </Button>
            ) : null}
            {prep.status === 'READY' ? <MockInterviewButton prep={prep} /> : null}
            {prep.status === 'READY' ? <PractiseLiveButton prepId={prep.id} /> : null}
            {prep.status === 'READY' ? <PractiseOnCallButton prepId={prep.id} /> : null}
            <Button icon="pencil" onClick={() => setEditing(true)}>
              Edit
            </Button>
            {prep.status === 'READY' ? (
              <Button icon="refresh" onClick={() => setConfirmRegenerate(true)}>
                Write it again
              </Button>
            ) : null}
            <Button variant="danger" icon="trash" onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          </>
        }
      />

      {regenerate.error ? (
        <Alert status="error" className="mb4">
          {describeError(regenerate.error)}
        </Alert>
      ) : null}
      {remove.error ? (
        <Alert status="error" className="mb4">
          {describeError(remove.error)}
        </Alert>
      ) : null}

      {prep.status === 'GENERATING' ? (
        <Generating />
      ) : prep.status === 'FAILED' ? (
        <Alert
          status="error"
          title="The prep did not finish"
          actions={
            <Button
              size="sm"
              variant="primary"
              icon="refresh"
              loading={regenerate.isPending}
              onClick={() => regenerate.mutate()}
            >
              Try again
            </Button>
          }
        >
          {prep.error ?? 'Something went wrong while writing it.'}
        </Alert>
      ) : (
        <Ready prep={prep} />
      )}

      {editing ? <EditDialog prep={prep} onClose={() => setEditing(false)} /> : null}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this interview prep?"
        description="Its plan, questions and your practice answers go with it."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() =>
          remove.mutate(prep.id, {
            onSuccess: () => navigate(learnPaths.interviewPreps, { replace: true }),
            onSettled: () => setConfirmDelete(false),
          })
        }
      />
      <ConfirmDialog
        open={confirmRegenerate}
        onOpenChange={setConfirmRegenerate}
        title="Write the plan and questions again?"
        description="AI writes a fresh plan and new questions for the time left. Your practice answers here are replaced."
        confirmLabel="Write it again"
        loading={regenerate.isPending}
        onConfirm={() =>
          regenerate.mutate(undefined, { onSettled: () => setConfirmRegenerate(false) })
        }
      />
    </div>
  );
}

function Generating() {
  const ai = usePrepAiSource();
  return (
    <div className="prep-layout">
      <Panel>
        <div className="row items-center g3" role="status" aria-live="polite">
          <UiSpinner label="Preparing" />
          <div>
            <div className="t-h4">Writing your plan and questions…</div>
            <div className="t-small">
              This usually takes a minute or two. The page updates by itself; you can leave and come
              back.
            </div>
          </div>
        </div>
        <ProgressBar pct={null} thin label="Preparing" />
      </Panel>
      <AiSourceNotice source={ai.data} loading={ai.isLoading} />
    </div>
  );
}

/** What the assistant is told this page shows: the prep, its gaps, and each question. */
export function prepScreen(prep: PrepView): string {
  const lines = [
    `Interview prep: ${prepTitle(prep)}, ${formatWhen(prep.scheduledAt)}`,
    prep.fit ? `Missing per the job description: ${prep.fit.skillsMissing}` : '',
    (prep.lessons ?? []).length > 0
      ? `Learn first: ${prep.lessons.map((l) => `${l.topic}${l.learnedAt ? ' (learned)' : ''}`).join(', ')}`
      : '',
    ...prep.questions.map((q, i) => {
      const head = `Q${i + 1} (${q.topic}): ${q.question}`;
      if (q.score === null) return `${head}\n  Not answered yet.`;
      return [
        head,
        `  Their answer: ${q.answer ?? ''}`,
        `  Score ${q.score}/10.`,
        q.feedback?.missed.length ? `  Missed: ${q.feedback.missed.join('; ')}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    }),
  ];
  return lines.filter(Boolean).join('\n').slice(0, 6_000);
}

/**
 * A ready prep, top to bottom: "Learn first" (a lesson per skill, so the
 * user learns before answering), what to expect and your progress, how you
 * fit the job, the company, the plan, then the practice questions across
 * the whole width, last.
 */
function Ready({ prep }: { prep: PrepView }) {
  const { answered, total, averageScore } = prep.progress;
  useAssistantScreen('Interview prep', prepScreen(prep));
  return (
    <div className="col g4">
      <div id="learn-first">
        <LearnFirst prep={prep} />
      </div>
      <div className="prep-top">
        {prep.plan ? (
          <Panel title="What to expect">
            <p className="t-body" style={{ margin: 0 }}>
              {prep.plan.summary}
            </p>
          </Panel>
        ) : (
          <span />
        )}
        <div className="col g4" style={{ minWidth: 0 }}>
          <Panel title="Your practice">
            <div className="grid grid-2 g3">
              <Stat label="Answered" value={`${answered}/${total}`} />
              <Stat
                label="Average score"
                value={formatScore(averageScore)}
                tone={
                  averageScore === null
                    ? 'default'
                    : averageScore >= 7
                      ? 'success'
                      : averageScore >= 4
                        ? 'warning'
                        : 'error'
                }
              />
            </div>
            <div className="mt3">
              <ProgressBar
                pct={total > 0 ? (answered / total) * 100 : 0}
                thin
                label={`${answered} of ${total} questions answered`}
              />
            </div>
          </Panel>
          <MockInterviewsPanel prep={prep} />
        </div>
      </div>
      {prep.jobDescription ? <FitPanel prep={prep} /> : null}
      <CompanyPanel prep={prep} />
      {prep.plan ? <PlanPanels plan={prep.plan} scheduledAt={prep.scheduledAt} /> : null}
      {prep.technologies.length > 0 ? (
        <Panel title="Technologies">
          <div className="row g2 wrap">
            {prep.technologies.map((t) => (
              <span key={t} className="chip chip-sm">
                {t}
              </span>
            ))}
          </div>
        </Panel>
      ) : null}
      <Questions prep={prep} />
    </div>
  );
}

const LEVEL: Record<FitLevel, { label: string; variant: BadgeVariant }> = {
  STRONG: { label: 'Strong overlap', variant: 'success' },
  PARTIAL: { label: 'Some overlap', variant: 'warning' },
  NONE: { label: 'No overlap', variant: 'error' },
  UNKNOWN: { label: 'Not stated', variant: 'neutral' },
};

const FIT_PARTS: {
  key: keyof PrepFit;
  title: string;
}[] = [
  { key: 'skillsRequired', title: 'Skills the job asks for' },
  { key: 'skillsMatched', title: 'What you have' },
  { key: 'skillsMissing', title: "What's missing" },
  { key: 'workOverlap', title: 'Work overlap' },
  { key: 'domainOverlap', title: 'Domain overlap' },
  { key: 'areasToStudy', title: 'Areas to look into' },
];

const KNOWN: Record<CompanyKnown, { label: string; variant: BadgeVariant }> = {
  WELL_KNOWN: { label: 'Well known', variant: 'success' },
  SOME: { label: 'Partly known: check the details', variant: 'warning' },
  LITTLE: { label: 'Little known: from the posting only', variant: 'warning' },
};

const BRIEF_PARTS = [
  { key: 'overview', title: 'What they do' },
  { key: 'productsAndClients', title: 'Products and clients' },
  { key: 'sizeAndStage', title: 'Size and stage' },
  { key: 'techAndWork', title: 'Tech and how they work' },
  { key: 'whyJoin', title: 'Why join, for you' },
  { key: 'checkBefore', title: 'Check before the interview' },
] as const;

/**
 * A short brief on the company. Written without web search, from the
 * posting and what Claude knows, so it says how much it knows.
 */
export function CompanyPanel({ prep }: { prep: PrepView }) {
  const rewrite = useRewriteBasics(prep.id);
  const brief = prep.companyBrief;
  const pending = basicsPending(prep);
  const name = prep.company ?? 'the company';

  return (
    <Panel
      title={`About ${name}`}

      action={
        <div className="row g2 wrap items-center">
          {brief ? (
            <Badge variant={KNOWN[brief.known].variant} size="sm">
              {KNOWN[brief.known].label}
            </Badge>
          ) : null}
          {brief || !pending ? (
            <Button
              size="sm"
              icon="refresh"
              loading={rewrite.isPending}
              onClick={() => rewrite.mutate()}
            >
              {brief ? 'Write again' : 'Write now'}
            </Button>
          ) : null}
        </div>
      }
    >
      {rewrite.error ? (
        <Alert status="error" className="mb3">
          {describeError(rewrite.error)}
        </Alert>
      ) : null}
      {brief ? (
        <>
          <div className="prep-fit">
            {BRIEF_PARTS.map(({ key, title }) => (
              <section key={key} aria-label={title} className="prep-fit-part">
                <h3 className="t-h4" style={{ fontSize: 13.5, margin: 0 }}>
                  {title}
                </h3>
                <p className="t-small" style={{ margin: '6px 0 0' }}>
                  {brief[key]}
                </p>
              </section>
            ))}
          </div>
          <section aria-label="Questions to ask them" className="mt3">
            <h3 className="t-h4" style={{ fontSize: 13.5, margin: 0 }}>
              Questions to ask them
            </h3>
            <ul className="t-small" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {brief.questionsToAsk.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          </section>
          <p className="t-caption mt3" style={{ marginBottom: 0 }}>
            Written from the job posting and what Claude already knows, without searching the web.
            Check the details on their website before the interview.
          </p>
        </>
      ) : pending ? (
        <div className="row items-center g3" role="status" aria-live="polite">
          <UiSpinner label="Writing" />
          <span className="t-small">
            Writing a brief on {name} and your introduction and HR questions…
          </span>
        </div>
      ) : (
        <p className="t-small" style={{ margin: 0 }}>
          Not written yet. Write it now for a brief on {name}, and practice questions for your
          introduction, your projects and HR (why you&apos;re switching, why this company, salary,
          notice period).
        </p>
      )}
    </Panel>
  );
}

/** How the user fits the job, from its description and their CV, written by AI. */
export function FitPanel({ prep }: { prep: PrepView }) {
  const rewrite = useRewriteFit(prep.id);
  const [showJd, setShowJd] = useState(false);
  const pending = fitPending(prep);
  const fit = prep.fit;

  return (
    <Panel
      title="How you fit this job"

      action={
        <div className="row g2 wrap">
          <Button size="sm" variant="ghost" onClick={() => setShowJd((v) => !v)}>
            {showJd ? 'Hide the job description' : 'Show the job description'}
          </Button>
          {fit || !pending ? (
            <Button
              size="sm"
              icon="refresh"
              loading={rewrite.isPending}
              onClick={() => rewrite.mutate()}
            >
              {fit ? 'Compare again' : 'Compare now'}
            </Button>
          ) : null}
        </div>
      }
    >
      {rewrite.error ? (
        <Alert status="error" className="mb3">
          {describeError(rewrite.error)}
        </Alert>
      ) : null}
      {fit ? (
        <div className="prep-fit">
          {FIT_PARTS.map(({ key, title }) => {
            const part = fit[key];
            const level = typeof part === 'string' ? null : LEVEL[part.level];
            return (
              <section key={key} aria-label={title} className="prep-fit-part">
                <div className="row items-center g2 wrap">
                  <h3 className="t-h4" style={{ fontSize: 13.5, margin: 0 }}>
                    {title}
                  </h3>
                  {level ? (
                    <Badge variant={level.variant} size="sm">
                      {level.label}
                    </Badge>
                  ) : null}
                </div>
                <p className="t-small" style={{ margin: '6px 0 0' }}>
                  {typeof part === 'string' ? part : part.text}
                </p>
              </section>
            );
          })}
        </div>
      ) : pending ? (
        <div className="row items-center g3" role="status" aria-live="polite">
          <UiSpinner label="Comparing" />
          <span className="t-small">
            Comparing the job description with your CV. This takes about a minute.
          </span>
        </div>
      ) : (
        <p className="t-small" style={{ margin: 0 }}>
          Not written yet. Compare now to see which skills the job asks for, which you have,
          what&apos;s missing and what to look into.
        </p>
      )}
      {showJd ? <pre className="prep-jd-text">{prep.jobDescription}</pre> : null}
    </Panel>
  );
}

const PRIORITY: Record<number, { label: string; variant: BadgeVariant }> = {
  1: { label: 'Top priority', variant: 'error' },
  2: { label: 'High', variant: 'warning' },
  3: { label: 'Worth a look', variant: 'neutral' },
};

function PlanPanels({ plan, scheduledAt }: { plan: PrepPlan; scheduledAt: string }) {
  const focus = [...plan.focusAreas].sort((a, b) => a.priority - b.priority);
  const schedule = [...plan.schedule].sort((a, b) => a.day - b.day);
  // The last day is the day before the interview; count back from there.
  const interviewDay = startOfDay(new Date(scheduledAt));
  const lastDay = schedule.length > 0 ? schedule[schedule.length - 1]!.day : 0;
  const today = new Date();

  return (
    <div className="prep-plan">
      <Panel title="Focus areas">
        <ol className="prep-focus">
          {focus.map((area) => {
            const p = PRIORITY[area.priority] ?? PRIORITY[3]!;
            return (
              <li key={area.topic} className="today-row" style={{ alignItems: 'flex-start' }}>
                <div style={{ minWidth: 0 }}>
                  <div className="t-h4" style={{ fontSize: 13.5 }}>
                    {area.topic}
                  </div>
                  <div className="t-small">{area.why}</div>
                </div>
                <Badge variant={p.variant} size="sm">
                  {p.label}
                </Badge>
              </li>
            );
          })}
        </ol>
      </Panel>

      <Panel title="Day by day">
        <ol className="prep-schedule">
          {schedule.map((entry) => {
            const date = new Date(interviewDay);
            date.setDate(date.getDate() - (lastDay - entry.day + 1));
            const isToday = sameDay(date, today);
            const done = startOfDay(date).getTime() < startOfDay(today).getTime();
            return (
              <li
                key={entry.day}
                className={`prep-day${isToday ? ' is-today' : ''}${done ? ' is-done' : ''}`}
                aria-current={isToday ? 'date' : undefined}
              >
                <div className="prep-day-when">
                  <div className="t-caption">Day {entry.day}</div>
                  <div className="t-small" style={{ fontWeight: 600 }}>
                    {formatDay(date)}
                  </div>
                  {isToday ? (
                    <Badge variant="primary" size="sm">
                      Today
                    </Badge>
                  ) : null}
                </div>
                <div className="t-small">{entry.focus}</div>
              </li>
            );
          })}
          <li className="prep-day is-interview">
            <div className="prep-day-when">
              <div className="t-caption">Interview</div>
              <div className="t-small" style={{ fontWeight: 600 }}>
                {formatDay(interviewDay)}
              </div>
            </div>
            <div className="t-small">{formatWhen(scheduledAt)}. Rest well the night before.</div>
          </li>
        </ol>
      </Panel>
    </div>
  );
}

interface QuestionSection {
  key: string;
  title: string;
  lesson: PrepLesson | null;
  questions: PrepQuestionView[];
}

/**
 * The practice questions in sections: introduction and HR first, then one
 * section per "Learn first" lesson, in the same order (easy to hard within
 * each), then the mixed round.
 */
export function questionSections(prep: PrepView): QuestionSection[] {
  const lessons = prep.lessons ?? [];
  const lessonIds = new Set(lessons.map((l) => l.id));
  const byOrder = (a: PrepQuestionView, b: PrepQuestionView) => a.order - b.order;
  const inLesson = (q: PrepQuestionView) => !!q.lessonId && lessonIds.has(q.lessonId);
  const sections: QuestionSection[] = [
    {
      key: 'hr',
      title: kindLabel('HR'),
      lesson: null,
      questions: prep.questions.filter((q) => q.kind === 'HR' && !inLesson(q)).sort(byOrder),
    },
    ...lessons.map((lesson, i) => ({
      key: lesson.id,
      title: `${i + 1}. ${lesson.topic}`,
      lesson,
      questions: prep.questions.filter((q) => q.lessonId === lesson.id).sort(byOrder),
    })),
    {
      key: 'mixed',
      title: 'Mixed round',
      lesson: null,
      questions: prep.questions.filter((q) => q.kind !== 'HR' && !inLesson(q)).sort(byOrder),
    },
  ];
  return sections.filter((s) => s.lesson !== null || s.questions.length > 0);
}

function Questions({ prep }: { prep: PrepView }) {
  const sections = questionSections(prep);
  let number = 0;

  return (
    <section className="col g5 mt2" style={{ minWidth: 0 }} aria-label="Practise the questions">
      <div>
        <h2 className="t-h3">Practise the questions</h2>
        <div className="t-small mt1">
          One section per topic, in the same order as Learn first: read a lesson, then practise its
          section. Answer out loud with Speak, or type; AI scores it out of 10. &quot;Show the
          answer&quot; shows what a strong answer covers.
        </div>
      </div>
      {sections.map((section) => {
        const answered = section.questions.filter((q) => q.answeredAt !== null);
        const avg =
          answered.length > 0
            ? answered.reduce((sum, q) => sum + (q.score ?? 0), 0) / answered.length
            : null;
        return (
          <section
            key={section.key}
            id={section.lesson ? `practice-${section.lesson.id}` : undefined}
            aria-label={section.title}
            className="col g3"
          >
            <div className="row items-center justify-between g2 wrap">
              <h3 className="t-h4 row items-center g2 wrap" style={{ margin: 0 }}>
                {section.title}
                <span className="t-caption">
                  {answered.length}/{section.questions.length}
                </span>
                {section.lesson?.learnedAt ? (
                  <Badge size="sm" variant="success" icon="check">
                    Learned
                  </Badge>
                ) : null}
              </h3>
              <div className="row items-center g2 wrap">
                {avg !== null ? (
                  <Badge variant={scoreVariant(avg)} size="sm">
                    Average {formatScore(avg)}
                  </Badge>
                ) : null}
                {section.lesson ? (
                  <SectionActions
                    prepId={prep.id}
                    lesson={section.lesson}
                    count={section.questions.length}
                  />
                ) : null}
              </div>
            </div>
            {section.questions.length > 0 ? (
              <div className="prep-question-grid">
                {section.questions.map((question) => (
                  <PrepQuestionCard
                    key={question.id}
                    prepId={prep.id}
                    question={question}
                    number={++number}
                  />
                ))}
              </div>
            ) : null}
          </section>
        );
      })}
    </section>
  );
}

/** A lesson's section: read the lesson, and write (more) questions, up to ten. */
function SectionActions({
  prepId,
  lesson,
  count,
}: {
  prepId: string;
  lesson: PrepLesson;
  count: number;
}) {
  const write = useWriteLessonQuestions(prepId);
  const writing = lesson.questionsStatus === 'WRITING' || write.isPending;
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => openLesson(lesson.id)}>
        Read the lesson
      </Button>
      {writing ? (
        <span className="row items-center g2 t-caption" role="status">
          <UiSpinner label="Writing questions" /> Writing questions…
        </span>
      ) : count < 10 ? (
        <Button
          size="sm"
          icon={count === 0 ? 'sparkles' : 'plus'}
          onClick={() =>
            write.mutate({ lessonId: lesson.id, count: count === 0 ? 6 : Math.min(4, 10 - count) })
          }
        >
          {count === 0 ? 'Write questions' : 'More questions'}
        </Button>
      ) : null}
      {lesson.questionsStatus === 'FAILED' && !writing ? (
        <span className="t-caption" style={{ color: 'var(--warning)' }}>
          {lesson.questionsError ?? "They couldn't be written."}
        </span>
      ) : null}
      {write.error ? (
        <span className="t-caption" style={{ color: 'var(--error)' }}>
          {describeError(write.error)}
        </span>
      ) : null}
    </>
  );
}

/** Opens a lesson in Learn first and scrolls to it. */
export function openLesson(lessonId: string) {
  window.dispatchEvent(new CustomEvent('offerpath:open-lesson', { detail: lessonId }));
  document.getElementById('learn-first')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
}

/**
 * Starts the prep's mock interview, or goes back to the one in progress.
 * The opening question is there at once, so this only waits on the server.
 */
export function MockInterviewButton({
  prep,
  size,
  variant = 'primary',
}: {
  prep: Pick<PrepView, 'id' | 'mockInterviews'>;
  size?: 'sm' | 'md';
  variant?: 'primary' | 'secondary';
}) {
  const navigate = useLearnNavigate();
  const start = useStartMockInterview(prep.id);
  const current = (prep.mockInterviews ?? []).find((m) => m.status === 'IN_PROGRESS');
  return (
    <>
      <Button
        variant={variant}
        size={size}
        icon={current ? 'play' : 'mic'}
        loading={start.isPending}
        onClick={() =>
          current
            ? navigate(learnPaths.mockInterview(current.id))
            : start.mutate({}, { onSuccess: (view) => navigate(learnPaths.mockInterview(view.id)) })
        }
      >
        {current ? 'Continue mock interview' : 'Start mock interview'}
      </Button>
      {start.error ? (
        <span className="t-caption text-error" role="alert">
          {describeError(start.error)}
        </span>
      ) : null}
    </>
  );
}

/** The mock interviews so far, newest first, each linking to its transcript and report. */
function MockInterviewsPanel({ prep }: { prep: PrepView }) {
  const interviews = prep.mockInterviews ?? [];
  return (
    <Panel title="Mock interview">
      <div className="t-small">
        A live interview with an AI interviewer who has read your CV and the job: an intro,
        technical questions, coding, then a wrap-up. It corrects your grammar as you go and writes a
        report at the end.
      </div>
      {interviews.length > 0 ? (
        <ul className="prep-mock-list mt3" aria-label="Past mock interviews">
          {interviews.map((m) => (
            <MockInterviewRow key={m.id} interview={m} />
          ))}
        </ul>
      ) : (
        <div className="t-caption mt3">No mock interviews yet.</div>
      )}
    </Panel>
  );
}

function MockInterviewRow({ interview }: { interview: MockInterviewSummary }) {
  return (
    <li>
      <LearnLink to={learnPaths.mockInterview(interview.id)} className="prep-mock-row">
        <div style={{ minWidth: 0 }}>
          <div className="t-small" style={{ fontWeight: 600 }}>
            {formatWhen(interview.startedAt)}
          </div>
          <div className="t-caption">
            {interview.answered} {interview.answered === 1 ? 'answer' : 'answers'}
            {interview.status === 'IN_PROGRESS' ? ` · ${stageLabel(interview.stage)}` : ''}
          </div>
        </div>
        <div className="row items-center g2 wrap" style={{ justifyContent: 'flex-end' }}>
          {interview.overallScore !== null ? (
            <Badge variant={scoreVariant(interview.overallScore)} size="sm">
              {formatScore(interview.overallScore)}
            </Badge>
          ) : null}
          {interview.verdict ? <VerdictBadge verdict={interview.verdict} size="sm" /> : null}
          {interview.status !== 'COMPLETED' ? <MockStatusBadge status={interview.status} /> : null}
        </div>
      </LearnLink>
    </li>
  );
}

/** What changed among the fields that make AI write the plan and questions again. */
export function rewriteChange(prep: PrepView, draft: PrepDraft): Partial<PrepUpdate> {
  const change: Partial<PrepUpdate> = {};
  const jobDescription = draft.jobDescription.trim() || null;
  if (jobDescription !== (prep.jobDescription?.trim() || null)) {
    change.jobDescription = jobDescription;
  }
  const technologies = draft.technologies.map((t) => t.trim()).filter(Boolean);
  if (technologies.join('\n') !== prep.technologies.join('\n')) change.technologies = technologies;
  if (draft.includeDsa !== (prep.includeDsa ?? false)) change.includeDsa = draft.includeDsa;
  const resume = resumeFromDraft(draft.cv);
  const saved = prep.resume ?? null;
  const same =
    resume === null
      ? saved === null
      : saved !== null &&
        saved.text.trim() === resume.text &&
        saved.source === resume.source &&
        (resume.source !== 'upload' || (saved.fileName ?? null) === (resume.fileName ?? null));
  if (!same) change.resume = resume;
  return change;
}

/**
 * Edits the prep with the same fields it was made with. Changing the job
 * description, technologies, DSA or the CV rewrites the plan and questions,
 * so that asks first.
 */
function EditDialog({ prep, onClose }: { prep: PrepView; onClose: () => void }) {
  const update = useUpdatePrep(prep.id);
  const [draft, setDraft] = useState<PrepDraft>(() => {
    const initial = isoToLocalInputs(prep.scheduledAt);
    return {
      company: prep.company ?? '',
      role: prep.role ?? '',
      jobDescription: prep.jobDescription ?? '',
      technologies: prep.technologies,
      date: initial.date,
      time: initial.time,
      includeDsa: prep.includeDsa ?? false,
      cv: cvDraftFrom(prep.resume),
    };
  });
  const [errors, setErrors] = useState<PrepErrors>({});
  const [pending, setPending] = useState<PrepUpdate | null>(null);

  const send = (change: PrepUpdate) =>
    update.mutate(change, { onSuccess: onClose, onSettled: () => setPending(null) });

  const save = () => {
    const { errors: found, input } = validatePrepDraft(draft, Date.now(), { allowPast: true });
    setErrors(found);
    if (!input) return;
    const rewrite = rewriteChange(prep, draft);
    const change: PrepUpdate = {
      company: input.company ?? null,
      role: input.role ?? null,
      scheduledAt: input.scheduledAt,
      ...rewrite,
    };
    if (Object.keys(rewrite).length > 0) setPending(change);
    else send(change);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Edit the interview"
      size="lg"
      dismissable={false}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={update.isPending}>
            Cancel
          </Button>
          <Button variant="primary" loading={update.isPending} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="col g4">
        <PrepFields
          draft={draft}
          onChange={setDraft}
          errors={errors}
          serverError={update.error}
          compact
        />
      </div>
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        title="Rewrite the plan and questions?"
        description="You changed the job description, technologies, DSA or the CV, so AI writes the plan and questions again. Your practice answers on the current questions are lost; mock interviews stay."
        confirmLabel="Save and rewrite"
        loading={update.isPending}
        onConfirm={() => pending && send(pending)}
      />
    </Dialog>
  );
}
