import {
  allPassed,
  type CheckRun,
  type Lesson,
  type Plugin,
  type Step,
} from '@offerpath/playgrounds';
import type { PluginRunner, RunnerStatus } from '@offerpath/playgrounds/browser';
import { Button, EmptyState, Spinner } from '@offerpath/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { CodeBlock } from '../../components/CodeBlock';
import { InlineMarkdown } from '../../components/Markdown';
import { LearnLink, learnPaths, useLearnNavigate } from '../../context';

import { CodeEditor } from './CodeEditor';
import { useLearnSummary, usePlugin, useProgressMap, useStepEvents } from './data';
import { readDraft, writeDraft } from './drafts';
import { hintText, solutionGate } from './help';
import { CHECK_AFTER_MS, useActiveTime, useRunner } from './hooks';
import { isPassed, lessonState } from './outline';
import { ChecksPanel, LessonMarkdown, NodeRunNote, OutputPanel } from './parts';
import { useLearnDark } from './theme';

/** A CHECK event (a red run) is sent at most this often; typing runs checks many times. */
const CHECK_EVENT_EVERY_MS = 20_000;

const FILE_NAME: Record<string, string> = {
  sql: 'query.sql',
  graphql: 'operation.graphql',
  javascript: 'code.js',
  typescript: 'tests.ts',
  tsx: 'tests.tsx',
  prisma: 'schema.prisma',
};

/**
 * `/learn/:pluginId/:lessonId[/:stepId]`: one step, full width. Without a
 * step id it opens the lesson's first step not passed yet.
 */
export function LearnStepPage({
  pluginId,
  lessonId,
  stepId,
}: {
  pluginId: string;
  lessonId: string;
  stepId?: string;
}) {
  useLearnDark();
  const navigate = useLearnNavigate();
  const plugin = usePlugin(pluginId);
  const summary = useLearnSummary();
  const progress = useProgressMap(pluginId);
  const { runner, status } = useRunner(plugin.data);
  const data = plugin.data;
  const lesson = data?.lessons.find((l) => l.id === lessonId);

  // A link to a lesson opens its first step not passed yet, once progress is known.
  const resolving = !stepId && !!lesson && summary.isLoading;
  const target =
    !stepId && lesson && !summary.isLoading
      ? (lesson.steps.find((s) => !isPassed(progress.get(s.key))) ?? lesson.steps[0])
      : undefined;
  useEffect(() => {
    if (target) navigate(learnPaths.learnLesson(pluginId, lessonId, target.id), { replace: true });
  }, [target, navigate, pluginId, lessonId]);

  if (plugin.isLoading || resolving || target) {
    return (
      <div className="row items-center justify-center g2" style={{ padding: 48 }}>
        <Spinner /> <span className="lp-muted">Opening the lesson…</span>
      </div>
    );
  }
  const step = lesson?.steps.find((s) => s.id === stepId || s.formerIds.includes(stepId ?? ''));
  if (!data || !lesson || !step) {
    return (
      <EmptyState
        icon="alert"
        title="This lesson isn't here"
        description="The plugin may have been removed or updated."
        action={
          <LearnLink to={learnPaths.learn} className="btn btn-primary">
            Back to Learn
          </LearnLink>
        }
      />
    );
  }
  return (
    <StepView
      key={step.key}
      plugin={data}
      lesson={lesson}
      step={step}
      runner={runner}
      runnerStatus={status}
    />
  );
}

function nextOf(plugin: Plugin, lesson: Lesson, step: Step): { lesson: Lesson; step: Step } | null {
  const i = lesson.steps.indexOf(step);
  if (i >= 0 && i + 1 < lesson.steps.length) return { lesson, step: lesson.steps[i + 1]! };
  const li = plugin.lessons.indexOf(lesson);
  const nextLesson = plugin.lessons[li + 1];
  return nextLesson ? { lesson: nextLesson, step: nextLesson.steps[0]! } : null;
}

function StepView({
  plugin,
  lesson,
  step,
  runner,
  runnerStatus,
}: {
  plugin: Plugin;
  lesson: Lesson;
  step: Step;
  runner: PluginRunner | null;
  runnerStatus: RunnerStatus;
}) {
  const navigate = useLearnNavigate();
  const pluginId = plugin.manifest.id;
  const summary = useLearnSummary();
  const progress = useProgressMap(pluginId);
  const mine = progress.get(step.key);
  const send = useStepEvents(plugin, step.key);
  const clock = useActiveTime();
  const isCode = step.kind === 'code';
  // Node plugins run in the desktop's helper: a run takes seconds, so they check on Check only.
  const nodePlugin = plugin.manifest.runtime.kind === 'node';

  const [code, setCode] = useState(() => readDraft(pluginId, step.key) ?? step.starter ?? '');
  const reviewStart = useRef(false);
  const [run, setRun] = useState<CheckRun | null>(null);
  const [running, setRunning] = useState(false);
  const [hintsOpen, setHintsOpen] = useState(0);
  const [solutionOpen, setSolutionOpen] = useState(false);
  const [gateReason, setGateReason] = useState<string | null>(null);
  const [passedNow, setPassedNow] = useState(false);
  const lastCheckEvent = useRef(0);
  // How this try goes, for spaced review: red runs reported, hints, the solution.
  const attempt = useRef({ failedRuns: 0, hints: 0, solution: false });
  // A step due for review starts again from the starter and counts as a new try.
  const [reviewing] = useState(() =>
    (summary.data?.review ?? []).some(
      (r) =>
        r.pluginId === pluginId &&
        r.stepId === step.key &&
        new Date(r.dueAt).getTime() <= Date.now(),
    ),
  );
  const passed = passedNow || (!reviewing && isPassed(mine));

  // START when the step opens; the time spent is sent with each event and when it closes.
  useEffect(() => {
    send('START', { contentHash: step.contentHash });
    return () => {
      const ms = clock.take();
      if (ms > 0) send('START', { ms, contentHash: step.contentHash });
    };
  }, [send, step.contentHash, clock]);

  const check = useCallback(
    async (source: string) => {
      if (!runner || !isCode) return;
      setRunning(true);
      try {
        const result = await runner.check(step, source);
        if (!result) return; // replaced by a newer run
        setRun(result);
        if (allPassed(result.checks)) {
          writeDraft(pluginId, step.key, null);
          if (!passedNow) {
            setPassedNow(true);
            send('PASS', {
              ms: clock.take(),
              contentHash: step.contentHash,
              attempt: { ...attempt.current },
            });
          }
        } else if (Date.now() - lastCheckEvent.current > CHECK_EVENT_EVERY_MS && !result.stopped) {
          lastCheckEvent.current = Date.now();
          attempt.current.failedRuns++;
          send('CHECK', {
            ms: clock.take(),
            contentHash: step.contentHash,
            failedChecks: result.checks.filter((c) => !c.ok).map((c) => c.id),
          });
        }
      } finally {
        setRunning(false);
      }
    },
    [runner, isCode, step, pluginId, passedNow, send, clock],
  );

  // A review starts from the starter, not the last code.
  useEffect(() => {
    if (reviewing && !reviewStart.current && step.starter !== undefined) {
      reviewStart.current = true;
      setCode(step.starter);
    }
  }, [reviewing, step.starter]);

  // Checks run by themselves 0.7 s after typing stops (and once the runner is there).
  useEffect(() => {
    if (!runner || !isCode || nodePlugin) return;
    const timer = window.setTimeout(() => void check(code), CHECK_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [code, runner, isCode, nodePlugin, check]);

  const onChange = (next: string) => {
    setCode(next);
    writeDraft(pluginId, step.key, next === step.starter ? null : next);
  };

  const openHint = () => {
    setHintsOpen((n) => Math.min(step.hints.length, n + 1));
    attempt.current.hints++;
    send('HINT', { ms: clock.take(), contentHash: step.contentHash });
  };

  const openSolution = (confirmed: boolean) => {
    const gate = solutionGate({
      passed,
      hintsOpened: hintsOpen,
      secondsOnStep: clock.secondsOpen(),
      confirmed,
    });
    if (!gate.allowed) {
      setGateReason(gate.reason);
      return;
    }
    setGateReason(null);
    setSolutionOpen(true);
    if (!passed) {
      attempt.current.solution = true;
      send('SOLUTION', { ms: clock.take(), contentHash: step.contentHash });
    }
  };

  const next = nextOf(plugin, lesson, step);
  const goNext = () => {
    if (next) navigate(learnPaths.learnLesson(pluginId, next.lesson.id, next.step.id));
    else navigate(learnPaths.learnPlugin(pluginId));
  };
  const markRead = () => {
    if (!passed) {
      setPassedNow(true);
      send('PASS', { ms: clock.take(), contentHash: step.contentHash });
    }
    goNext();
  };

  const stepIndex = lesson.steps.indexOf(step) + 1;
  const today = summary.data?.today;
  const goal = summary.data?.goalMinutes ?? 20;
  const statusText =
    runnerStatus.state === 'starting'
      ? runnerStatus.message
      : runnerStatus.state === 'error'
        ? runnerStatus.message
        : null;

  const hints = useMemo(
    () => step.hints.slice(0, hintsOpen).map((_, i) => hintText(step.hints, i)),
    [step.hints, hintsOpen],
  );

  return (
    <div className="lp-step">
      <div className="lp-step-top">
        <nav className="lp-crumbs" aria-label="Breadcrumb">
          <LearnLink to={learnPaths.learn}>Learn</LearnLink>
          <span className="lp-faint">/</span>
          <LearnLink to={learnPaths.learnPlugin(pluginId)}>{plugin.manifest.title}</LearnLink>
          <span className="lp-faint">/</span>
          <span>{lesson.title}</span>
        </nav>
        <div className="row items-center g4 t-small lp-muted wrap">
          {today && (
            <span>
              {today.minutes} / {goal} min today
            </span>
          )}
          <span className="lp-dots" aria-label={`Step ${stepIndex} of ${lesson.steps.length}`}>
            {lesson.steps.map((s) => (
              <span
                key={s.key}
                className={
                  s.key === step.key
                    ? 'is-current'
                    : isPassed(progress.get(s.key))
                      ? 'is-done'
                      : undefined
                }
              />
            ))}
          </span>
        </div>
      </div>

      <div className="lp-step-body">
        <nav className="lp-lessons" aria-label="Lessons">
          <div className="lp-eyebrow lp-faint" style={{ padding: '0 10px 10px' }}>
            {plugin.manifest.title} · {plugin.lessons.length} lessons
          </div>
          {plugin.lessons.map((l) => {
            const st = lessonState(l, progress);
            const current = l.id === lesson.id;
            return (
              <LearnLink
                key={l.id}
                to={learnPaths.learnLesson(pluginId, l.id)}
                aria-label={`${l.order} ${l.title}${st.state === 'done' ? ', done' : ''}`}
              >
                <span
                  className={
                    st.state === 'done'
                      ? 'lp-mark-done'
                      : current
                        ? 'lp-mark-current'
                        : 'lp-mark-todo'
                  }
                  aria-hidden
                >
                  {st.state === 'done' ? '✓' : current ? '●' : st.state === 'started' ? '◐' : '○'}
                </span>
                <span>
                  {l.order} {l.title}
                </span>
              </LearnLink>
            );
          })}
        </nav>

        <section className="lp-content" aria-label="This step">
          <div className="t-small" style={{ color: 'var(--primary)', fontWeight: 600 }}>
            Step {stepIndex} of {lesson.steps.length}
            {step.minutes ? ` · about ${step.minutes} min` : ''}
          </div>
          <h1>{step.title}</h1>
          {reviewing && !passedNow && (
            <div className="lp-help" role="note">
              <strong>Review.</strong> You found this step hard before. Solve it again from the
              start; it comes back later, further apart, until it feels easy.
            </div>
          )}
          {stepIndex === 1 && lesson.concept && <LessonMarkdown content={lesson.concept} />}
          {step.concept && <LessonMarkdown content={step.concept} />}
          {step.interview && (
            <div className="lp-say">
              <strong>Say this in the interview</strong>
              <p className="t-body" style={{ margin: 0 }}>
                <InlineMarkdown content={step.interview.replace(/\n+/g, ' ')} />
              </p>
            </div>
          )}

          {step.kind === 'predict' ? (
            <PredictStep step={step} onRight={markRead} />
          ) : !isCode ? (
            <div className="row g2">
              <Button variant="primary" onClick={markRead}>
                {next ? 'Done, next step' : 'Done'}
              </Button>
            </div>
          ) : (
            <>
              {step.task && (
                <div className="col g2">
                  <strong className="t-small">Your task</strong>
                  <LessonMarkdown content={step.task} />
                </div>
              )}
              <div className="col g3">
                <strong className="t-small">Stuck? Help comes one step at a time</strong>
                <div className="row g2 wrap">
                  {hintsOpen < step.hints.length && (
                    <Button size="sm" variant="secondary" onClick={openHint}>
                      {hintsOpen === 0 ? '1 · Hint' : `${hintsOpen + 1} · Another hint`}
                    </Button>
                  )}
                  {step.solution !== undefined && !solutionOpen && (
                    <Button size="sm" variant="ghost" onClick={() => openSolution(false)}>
                      {passed ? 'See the official solution' : 'Solution'}
                    </Button>
                  )}
                </div>
                {hints.map((h, i) => (
                  <div key={i} className="lp-help" data-testid="hint">
                    <LessonMarkdown content={`**Hint ${i + 1}:** ${h.text}`} />
                  </div>
                ))}
                {gateReason && (
                  <div className="lp-help" role="alert">
                    <p className="t-body" style={{ margin: '0 0 8px' }}>
                      {gateReason}
                    </p>
                    <div className="row g2 wrap">
                      {hintsOpen < step.hints.length && (
                        <Button size="sm" variant="secondary" onClick={openHint}>
                          Show a hint
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => openSolution(true)}>
                        Show the solution anyway
                      </Button>
                    </div>
                  </div>
                )}
                {solutionOpen && step.solution !== undefined && (
                  <div className="col g2" aria-label="Solution">
                    <CodeBlock code={step.solution.trimEnd()} language={step.lang ?? null} />
                    <div className="row g2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onChange(step.solution!)}
                      >
                        Put it in the editor
                      </Button>
                    </div>
                  </div>
                )}
              </div>
              {passed && (
                <div className="lp-help is-win" role="status">
                  <p className="t-body" style={{ margin: '0 0 10px' }}>
                    <strong>Step done.</strong>{' '}
                    {step.why ?? 'Every check passes. Your progress is saved.'}
                  </p>
                  <Button variant="primary" size="sm" onClick={goNext}>
                    {next ? 'Next step' : 'Back to the lessons'}
                  </Button>
                </div>
              )}
            </>
          )}
        </section>

        {isCode && (
          <section className="lp-work" aria-label="Editor and checks">
            <div className="row justify-between items-center g2 wrap">
              <div className="t-small lp-muted">
                {FILE_NAME[step.lang ?? ''] ?? 'code'} ·{' '}
                {plugin.manifest.offline
                  ? 'runs in the app, offline'
                  : nodePlugin && !runner
                    ? 'runs in the desktop app'
                    : 'runs on this computer'}
              </div>
              <div className="row g2">
                <Button size="sm" variant="secondary" onClick={() => onChange(step.starter ?? '')}>
                  Reset
                </Button>
                <Button size="sm" variant="primary" onClick={() => void check(code)}>
                  Check · Ctrl+Enter
                </Button>
              </div>
            </div>
            <CodeEditor
              value={code}
              lang={step.lang}
              onChange={onChange}
              onCheck={() => void check(code)}
              label={`${step.title}: your code`}
            />
            {nodePlugin && !runner ? (
              <NodeRunNote />
            ) : (
              <ChecksPanel
                run={run}
                running={running || !runner}
                status={
                  statusText ??
                  (nodePlugin && !run && !running
                    ? 'Press Check to run them on this computer.'
                    : null)
                }
              />
            )}
            {run && <OutputPanel output={run.output} />}
          </section>
        )}
      </div>
    </div>
  );
}

function PredictStep({ step, onRight }: { step: Step; onRight: () => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const right = picked !== null && picked === step.answer;
  return (
    <div className="col g3">
      {step.task && <LessonMarkdown content={step.task} />}
      <div className="col g2" role="radiogroup" aria-label="Your answer">
        {step.choices.map((c, i) => (
          <label key={i} className="row g2 items-center lp-help" style={{ cursor: 'pointer' }}>
            <input
              type="radio"
              name={`predict-${step.key}`}
              checked={picked === i}
              onChange={() => setPicked(i)}
            />
            <InlineMarkdown content={c} />
          </label>
        ))}
      </div>
      {picked !== null && (
        <div className={`lp-help${right ? ' is-win' : ''}`} role="status">
          {right ? 'Right.' : 'Not quite. Read the code once more and try again.'}
          {right && (
            <div className="mt2">
              <Button size="sm" variant="primary" onClick={onRight}>
                Next step
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
