import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  PageHeader,
  Panel,
  ScoreChip,
  SidePanel,
  scoreLevel,
} from '@offerpath/ui';
import { useMemo, useState, type MouseEvent, type ReactNode } from 'react';

import { describeError } from '../../components/AiOffline';
import { useAssistantScreen } from '../../components/OfferpathAssistant';
import { Spinner } from '../../components/ui';
import {
  learnPaths,
  LearnLink,
  useLearnNavigate,
  useLearnNavigator,
  workspaceTab,
  type WorkspaceTab,
} from '../../context';
import {
  useDeletePrep,
  useInterviewPrep,
  useRegeneratePrep,
  type PrepQuestionView,
  type PrepView,
} from '../../lib/interview-prep';
import { countdown, formatWhen, isPast } from '../../lib/when';
import { LearnFirst } from '../interview-prep/LearnFirst';
import { useLearnTrack, useReadiness } from '../learn/tracks';
import {
  CompanyPanel,
  ContinueMockButton,
  EditDialog,
  FitPanel,
  Generating,
  MockInterviewsPanel,
  PlanPanels,
  prepScreen,
  questionSections,
  SectionActions,
} from '../interview-prep/PrepDetail';
import { PrepQuestionPane } from '../interview-prep/PrepQuestion';
import { generatedByLabel, prepTitle } from '../interview-prep/shared';
import { PastPracticeList, PracticeStart } from '../practice-hub/PracticeHub';

const TAB_LABEL: Record<WorkspaceTab, string> = {
  overview: 'Overview',
  learn: 'Learn first',
  questions: 'Questions',
  practice: 'Practice',
  'cheat-sheet': 'Cheat sheet',
};

/**
 * One real interview's workspace (docs/interview-prep.md): everything for it
 * in one place, a tab each. **Overview** (the date, the company, how you
 * fit, readiness), **Learn first** (the prep's lessons, each linking to the
 * Learn plugin lesson that teaches it), **Questions** (answer and get graded
 * line by line), **Practice** (any way to practise, for this interview, and
 * its reports) and **Cheat sheet** (to read before the call, printable).
 *
 * It replaced the prep page (`/interview-prep/:id` redirects here), the
 * Practice hub's entry point for a prep and the mock interview list.
 */
export function InterviewWorkspace({
  prepId,
  tab = 'overview',
  practiceRoom = false,
}: {
  prepId: string;
  /** The address's tab (`/interview/:id/:tab`). */
  tab?: string | null;
  /** Whether this app has the practice room route (`/practice-room`). */
  practiceRoom?: boolean;
}) {
  const navigate = useLearnNavigate();
  const { data: prep, isLoading, error, refetch } = useInterviewPrep(prepId);
  const regenerate = useRegeneratePrep(prepId);
  const remove = useDeletePrep();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [current, setCurrent] = useState<WorkspaceTab>(workspaceTab(tab));
  // Where another tab sends you: a lesson to open, a question section to show.
  const [lessonToOpen, setLessonToOpen] = useState<string | null>(null);
  const [sectionToShow, setSectionToShow] = useState<string | null>(null);
  // A new address (a link while the workspace is open) wins.
  const [seenTab, setSeenTab] = useState(tab);
  if (seenTab !== tab) {
    setSeenTab(tab);
    setCurrent(workspaceTab(tab));
  }

  const go = (next: WorkspaceTab) => {
    setCurrent(next);
    navigate(learnPaths.interviewPrep(prepId, next), { replace: true });
  };

  if (isLoading) return <Spinner label="Loading the interview" />;
  if (!prep) {
    return (
      <div>
        <PageHeader title="Interview" />
        <Alert
          status="error"
          title="This interview did not load"
          actions={
            <>
              <Button size="sm" onClick={() => void refetch()}>
                Try again
              </Button>
              <Button size="sm" variant="ghost" onClick={() => navigate(learnPaths.interviewPreps)}>
                All interviews
              </Button>
            </>
          }
        >
          {describeError(error)}
        </Alert>
      </div>
    );
  }

  const ready = prep.status === 'READY';

  return (
    <div className="interview-workspace">
      <WorkspaceHeader
        prep={prep}
        current={current}
        onTab={go}
        actions={
          <>
            {ready ? (
              <Button variant="primary" icon="mic" onClick={() => go('practice')}>
                Practise aloud
              </Button>
            ) : null}
            {ready ? <ContinueMockButton prep={prep} /> : null}
            <Button variant="ghost" icon="pencil" onClick={() => setEditing(true)}>
              Edit
            </Button>
            {ready ? (
              <Button variant="ghost" icon="refresh" onClick={() => setConfirmRegenerate(true)}>
                Write it again
              </Button>
            ) : null}
            <Button variant="ghost" icon="trash" onClick={() => setConfirmDelete(true)}>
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
        <ReadyTab
          prep={prep}
          tab={current}
          practiceRoom={practiceRoom}
          lessonToOpen={lessonToOpen}
          sectionToShow={sectionToShow}
          onReadLesson={(lessonId) => {
            setLessonToOpen(lessonId);
            go('learn');
          }}
          onPractiseLesson={(lessonId) => {
            setSectionToShow(lessonId);
            go('questions');
          }}
          onTab={go}
        />
      )}

      {editing ? <EditDialog prep={prep} onClose={() => setEditing(false)} /> : null}
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this interview?"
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

/** The old prep page's name: the workspace on its Overview. */
export function PrepDetail({ prepId }: { prepId: string }) {
  return <InterviewWorkspace prepId={prepId} />;
}

/** "Today 16:00 · in 6 h 20 min", gold while it is within a day. */
function whenLine(prep: PrepView, now = Date.now()): { text: string; soon: boolean } {
  const at = new Date(prep.scheduledAt).getTime();
  if (isPast(prep.scheduledAt, now))
    return { text: `${formatWhen(prep.scheduledAt)} · passed`, soon: false };
  return {
    text: `${formatWhen(prep.scheduledAt)} · ${countdown(prep.scheduledAt, now)}`,
    soon: at - now < 24 * 60 * 60 * 1000,
  };
}

function WorkspaceHeader({
  prep,
  current,
  onTab,
  actions,
}: {
  prep: PrepView;
  current: WorkspaceTab;
  onTab: (tab: WorkspaceTab) => void;
  actions: ReactNode;
}) {
  const navigator = useLearnNavigator();
  // Practice questions and the Learn track, half each (docs/learn.md "Learn tracks").
  const readiness = useReadiness(prep);
  const track = useLearnTrack(prep);
  const when = whenLine(prep);
  const counts: Partial<Record<WorkspaceTab, string>> = {
    learn: track && track.total > 0 ? `${track.done}/${track.total}` : undefined,
    questions:
      prep.progress.total > 0 ? `${prep.progress.answered}/${prep.progress.total}` : undefined,
    practice:
      prep.mockInterviews.length > 0
        ? `${prep.mockInterviews.length} ${prep.mockInterviews.length === 1 ? 'mock' : 'mocks'}`
        : undefined,
  };
  return (
    <header className="workspace-head">
      <div className="workspace-head-row">
        <div style={{ minWidth: 0 }}>
          <div className={`workspace-when${when.soon ? ' is-soon' : ''}`}>{when.text}</div>
          <h1 className="t-h1 workspace-title">{prepTitle(prep)}</h1>
        </div>
        <div className="row items-center g2 wrap workspace-actions">
          {readiness !== null ? (
            <span className="workspace-readiness" aria-label={`Readiness ${readiness}%`}>
              <span className="t-small">Readiness</span>
              <strong>{readiness}%</strong>
            </span>
          ) : null}
          {actions}
        </div>
      </div>
      <nav className="workspace-tabs" aria-label="Workspace">
        {(Object.keys(TAB_LABEL) as WorkspaceTab[]).map((t) => (
          <a
            key={t}
            className="workspace-tab"
            href={navigator.href(learnPaths.interviewPrep(prep.id, t))}
            aria-current={t === current ? 'page' : undefined}
            onClick={(e: MouseEvent<HTMLAnchorElement>) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              onTab(t);
            }}
          >
            {TAB_LABEL[t]}
            {counts[t] ? ` · ${counts[t]}` : ''}
          </a>
        ))}
      </nav>
    </header>
  );
}

function ReadyTab({
  prep,
  tab,
  practiceRoom,
  lessonToOpen,
  sectionToShow,
  onReadLesson,
  onPractiseLesson,
  onTab,
}: {
  prep: PrepView;
  tab: WorkspaceTab;
  practiceRoom: boolean;
  lessonToOpen: string | null;
  sectionToShow: string | null;
  onReadLesson: (lessonId: string) => void;
  onPractiseLesson: (lessonId: string) => void;
  onTab: (tab: WorkspaceTab) => void;
}) {
  useAssistantScreen('Interview workspace', prepScreen(prep));
  switch (tab) {
    case 'learn':
      return (
        <LearnFirst
          key={lessonToOpen ?? ''}
          prep={prep}
          initialOpenId={lessonToOpen}
          onPractise={onPractiseLesson}
        />
      );
    case 'questions':
      return (
        <QuestionsTab
          key={sectionToShow ?? ''}
          prep={prep}
          sectionKey={sectionToShow}
          onReadLesson={onReadLesson}
          onTab={onTab}
        />
      );
    case 'practice':
      return <PracticeTab prep={prep} practiceRoom={practiceRoom} />;
    case 'cheat-sheet':
      return <CheatSheet prep={prep} />;
    default:
      return <OverviewTab prep={prep} onTab={onTab} />;
  }
}

// -- Overview -------------------------------------------------------------------

function OverviewTab({ prep, onTab }: { prep: PrepView; onTab: (tab: WorkspaceTab) => void }) {
  const { answered, total, averageScore } = prep.progress;
  const readiness = useReadiness(prep);
  const track = useLearnTrack(prep);
  const by = generatedByLabel(prep.generatedBy);
  return (
    <div className="workspace-overview">
      <div className="col g4" style={{ minWidth: 0 }}>
        {prep.plan ? (
          <Panel title="What to expect">
            <p className="t-body" style={{ margin: 0 }}>
              {prep.plan.summary}
            </p>
          </Panel>
        ) : null}
        {prep.jobDescription ? <FitPanel prep={prep} /> : null}
        <CompanyPanel prep={prep} />
        {prep.plan ? <PlanPanels plan={prep.plan} scheduledAt={prep.scheduledAt} /> : null}
      </div>
      <div className="col g4">
        <SidePanel
          eyebrow="Readiness"
          title={readiness === null ? 'Not started' : `${readiness}% ready`}
          tone="focus"
        >
          <div className="col g2 t-small">
            <div className="row justify-between">
              <span>Questions answered</span>
              <strong>
                {answered}/{total}
              </strong>
            </div>
            <div className="row justify-between items-center">
              <span>Average score</span>
              {averageScore !== null ? (
                <ScoreChip score={Math.round(averageScore * 10) / 10} size="sm" />
              ) : (
                <span className="t-caption">None yet</span>
              )}
            </div>
            <div className="row justify-between">
              <span>Learn track</span>
              <strong>
                {track?.done ?? 0}/{track?.total ?? 0} lessons
              </strong>
            </div>
            <div className="row justify-between">
              <span>Mock interviews</span>
              <strong>{prep.mockInterviews.length}</strong>
            </div>
          </div>
          <div className="row g2 wrap mt3">
            <Button size="sm" variant="primary" onClick={() => onTab('questions')}>
              Answer questions
            </Button>
            <Button size="sm" onClick={() => onTab('learn')}>
              Learn first
            </Button>
          </div>
        </SidePanel>
        <SidePanel eyebrow="The interview" title={formatWhen(prep.scheduledAt)}>
          <div className="col g2 t-small">
            <span>
              {isPast(prep.scheduledAt)
                ? 'It has passed.'
                : `It is ${countdown(prep.scheduledAt)}.`}{' '}
              It is in your <LearnLink to={learnPaths.calendar}>Calendar</LearnLink>.
            </span>
            {prep.jdSource ? (
              <span className="t-caption">
                {prep.jdSource === 'email'
                  ? 'Job description from the invite email.'
                  : 'Job description from your application.'}
              </span>
            ) : null}
            {by ? <span className="t-caption">{by}.</span> : null}
          </div>
        </SidePanel>
        {prep.technologies.length > 0 ? (
          <SidePanel title="Technologies">
            <div className="row g2 wrap">
              {prep.technologies.map((t) => (
                <span key={t} className="chip chip-sm">
                  {t}
                </span>
              ))}
            </div>
          </SidePanel>
        ) : null}
      </div>
    </div>
  );
}

// -- Questions ------------------------------------------------------------------

function scoreClass(score: number): string {
  return `is-${scoreLevel(score)}`;
}

function QuestionsTab({
  prep,
  sectionKey,
  onReadLesson,
  onTab,
}: {
  prep: PrepView;
  sectionKey: string | null;
  onReadLesson: (lessonId: string) => void;
  onTab: (tab: WorkspaceTab) => void;
}) {
  const sections = useMemo(() => questionSections(prep), [prep]);
  const ordered = sections.flatMap((s) => s.questions);
  // A lesson's section with no questions yet, chosen to write them.
  const [emptySection, setEmptySection] = useState<string | null>(sectionKey);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const section = sectionKey ? sections.find((s) => s.key === sectionKey) : null;
    const pool = section && section.questions.length > 0 ? section.questions : ordered;
    return (pool.find((q) => q.answeredAt === null) ?? pool[0])?.id ?? null;
  });
  const selected = selectedId ? (ordered.find((q) => q.id === selectedId) ?? null) : null;
  const section = selected
    ? sections.find((s) => s.questions.some((q) => q.id === selected.id))
    : (sections.find((s) => s.key === emptySection) ?? null);
  const next = selected ? ordered[ordered.indexOf(selected) + 1] : undefined;

  return (
    <div className="workspace-questions">
      <nav className="workspace-qnav" aria-label="Questions">
        {sections.map((s) => {
          const done = s.questions.filter((q) => q.answeredAt !== null).length;
          return (
            <div key={s.key} className="col">
              <div className="t-eyebrow workspace-qnav-group">
                {s.title} · {done}/{s.questions.length}
              </div>
              {s.questions.length === 0 && s.lesson ? (
                <div className="t-caption" style={{ padding: '0 10px 6px' }}>
                  No questions yet.{' '}
                  <button
                    type="button"
                    className="btn-link"
                    onClick={() => {
                      setSelectedId(null);
                      setEmptySection(s.key);
                    }}
                    aria-label={`Write questions for ${s.lesson.topic}`}
                  >
                    Write them
                  </button>
                </div>
              ) : null}
              {s.questions.map((q) => (
                <QuestionNavItem
                  key={q.id}
                  question={q}
                  current={q.id === selected?.id}
                  onSelect={() => setSelectedId(q.id)}
                />
              ))}
            </div>
          );
        })}
      </nav>

      <main style={{ minWidth: 0 }} className="col g3">
        {section?.lesson ? (
          <div className="row items-center g2 wrap">
            <SectionActions
              prepId={prep.id}
              lesson={section.lesson}
              count={section.questions.length}
              onRead={onReadLesson}
            />
          </div>
        ) : null}
        {selected ? (
          <PrepQuestionPane
            key={selected.id}
            prepId={prep.id}
            question={selected}
            eyebrow={`${section?.title ?? ''} · difficulty ${selected.difficulty}/5`}
            onNext={next ? () => setSelectedId(next.id) : undefined}
          />
        ) : (
          <div className="t-small">
            No questions yet. Open a lesson in Learn first and write its questions.
          </div>
        )}
      </main>

      <aside className="col g3" aria-label="Workspace summary">
        <FitSummary prep={prep} />
        <LearnSummary prep={prep} onReadLesson={onReadLesson} onTab={onTab} />
        {prep.companyBrief?.questionsToAsk.length ? (
          <SidePanel title="Ask them">
            <ul className="t-small" style={{ margin: 0, paddingLeft: 18 }}>
              {prep.companyBrief.questionsToAsk.slice(0, 4).map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          </SidePanel>
        ) : null}
      </aside>
    </div>
  );
}

function QuestionNavItem({
  question,
  current,
  onSelect,
}: {
  question: PrepQuestionView;
  current: boolean;
  onSelect: () => void;
}) {
  const score = question.answeredAt !== null ? question.score : null;
  return (
    <button
      type="button"
      className="workspace-qnav-item"
      aria-current={current ? 'true' : undefined}
      onClick={onSelect}
    >
      <span className="truncate">{question.question}</span>
      {score !== null ? (
        <span
          className={`workspace-qnav-score ${scoreClass(score)}`}
          aria-label={`Score ${score} of 10`}
        >
          {score}
        </span>
      ) : (
        <span className="workspace-qnav-score t-caption">new</span>
      )}
    </button>
  );
}

function FitSummary({ prep }: { prep: PrepView }) {
  const fit = prep.fit;
  if (!fit) return null;
  const word = { STRONG: 'strong', PARTIAL: 'some', NONE: 'none', UNKNOWN: 'not stated' } as const;
  return (
    <SidePanel title="How you fit">
      <div className="t-small col g1">
        <span>
          Work overlap: <strong>{word[fit.workOverlap.level]}</strong>
        </span>
        <span>
          Domain: <strong>{word[fit.domainOverlap.level]}</strong>
        </span>
        <span>Missing: {fit.skillsMissing}</span>
      </div>
    </SidePanel>
  );
}

function LearnSummary({
  prep,
  onReadLesson,
  onTab,
}: {
  prep: PrepView;
  onReadLesson: (lessonId: string) => void;
  onTab: (tab: WorkspaceTab) => void;
}) {
  if (prep.lessons.length === 0) return null;
  const learned = prep.lessons.filter((l) => l.learnedAt).length;
  const todo = prep.lessons.filter((l) => !l.learnedAt).slice(0, 3);
  return (
    <SidePanel
      title="Learn first"
      action={
        <span className="t-caption">
          {learned} of {prep.lessons.length}
        </span>
      }
    >
      <div className="col g2 t-small">
        {todo.map((l) => (
          <div key={l.id} className="row justify-between g2">
            <span className="truncate">{l.topic}</span>
            <button type="button" className="btn-link" onClick={() => onReadLesson(l.id)}>
              Open
            </button>
          </div>
        ))}
        {todo.length === 0 ? <span>Every lesson learned.</span> : null}
        <button type="button" className="btn-link" onClick={() => onTab('learn')}>
          All lessons
        </button>
      </div>
    </SidePanel>
  );
}

// -- Practice -------------------------------------------------------------------

function PracticeTab({ prep, practiceRoom }: { prep: PrepView; practiceRoom: boolean }) {
  return (
    <div className="workspace-practice">
      <PracticeStart fixedPrepId={prep.id} practiceRoom={practiceRoom} />
      <div className="workspace-overview">
        <PastPracticeList prepId={prep.id} title="Reports for this interview" />
        <MockInterviewsPanel prep={prep} />
      </div>
    </div>
  );
}

// -- Cheat sheet ----------------------------------------------------------------

/** Your best answers: scored 7 or more, best first. */
export function bestAnswers(prep: PrepView, limit = 6): PrepQuestionView[] {
  return prep.questions
    .filter((q) => q.score !== null && q.score >= 7 && (q.answer || q.feedback?.improvedAnswer))
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, limit);
}

/**
 * One page to read before the call, printable: the key points, the lines
 * to say for each topic, your best answers, and what to ask them.
 */
function CheatSheet({ prep }: { prep: PrepView }) {
  const focus = [...(prep.plan?.focusAreas ?? [])].sort((a, b) => a.priority - b.priority);
  const lines = prep.lessons
    .map((l) => ({ topic: l.topic, line: l.content?.yourAngle || l.content?.inTheInterview || '' }))
    .filter((l) => l.line);
  const best = bestAnswers(prep);
  const brief = prep.companyBrief;
  return (
    <div className="col g4">
      <div className="row items-center justify-between g2 wrap no-print">
        <p className="t-small" style={{ margin: 0 }}>
          Read it before the call. It prints on one or two pages.
        </p>
        <Button icon="fileText" onClick={() => window.print()}>
          Print
        </Button>
      </div>
      <div className="cheat-sheet" aria-label="Cheat sheet">
        <SidePanel eyebrow={formatWhen(prep.scheduledAt)} title="Key points">
          {prep.plan ? (
            <p className="t-small" style={{ marginTop: 0 }}>
              {prep.plan.summary}
            </p>
          ) : null}
          {focus.length > 0 ? (
            <ol className="t-small">
              {focus.slice(0, 6).map((f) => (
                <li key={f.topic}>
                  <strong>{f.topic}</strong>: {f.why}
                </li>
              ))}
            </ol>
          ) : null}
          {prep.fit ? (
            <p className="t-small">
              <strong>You have:</strong> {prep.fit.skillsMatched}
            </p>
          ) : null}
        </SidePanel>
        {brief ? (
          <SidePanel title={`Why ${prep.company ?? 'this company'}`}>
            <p className="t-small" style={{ marginTop: 0 }}>
              {brief.whyJoin}
            </p>
            <p className="t-small">
              <strong>Check before:</strong> {brief.checkBefore}
            </p>
          </SidePanel>
        ) : null}
        {lines.length > 0 ? (
          <SidePanel title="Interview lines">
            <ul className="t-small">
              {lines.map((l) => (
                <li key={l.topic}>
                  <strong>{l.topic}</strong>: {l.line}
                </li>
              ))}
            </ul>
          </SidePanel>
        ) : null}
        <SidePanel title="Your best answers">
          {best.length === 0 ? (
            <p className="t-small" style={{ marginTop: 0 }}>
              Answers you score 7 or more on show here. Answer a few in Questions.
            </p>
          ) : (
            <div className="col g3">
              {best.map((q) => (
                <div key={q.id}>
                  <div className="row items-center justify-between g2">
                    <strong className="t-small">{q.question}</strong>
                    <Badge size="sm" variant="success">
                      {q.score}/10
                    </Badge>
                  </div>
                  <p className="t-small cheat-sheet-answer">
                    {q.feedback?.improvedAnswer || q.answer}
                  </p>
                </div>
              ))}
            </div>
          )}
        </SidePanel>
        {brief?.questionsToAsk.length ? (
          <SidePanel title="Ask them">
            <ul className="t-small">
              {brief.questionsToAsk.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          </SidePanel>
        ) : null}
      </div>
    </div>
  );
}
