import {
  allPassed,
  CSS_FILE,
  defaultPageFile,
  goldIsOpen,
  HTML_FILE,
  joinPageFiles,
  pageFileLang,
  pageSource,
  reviewVariant,
  splitPageFiles,
  stretchPassed,
  withVariant,
  type CheckRun,
  type Lesson,
  type Plugin,
  type Step,
} from '@offerpath/playgrounds';
import type { PluginRunner, RunnerStatus } from '@offerpath/playgrounds/browser';
import { Badge, Button, EmptyState, Spinner } from '@offerpath/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { InlineMarkdown } from '../../components/Markdown';
import { useAssistantScreen } from '../../components/OfferpathAssistant';
import { LearnLink, learnPaths, useLearnNavigate } from '../../context';

import { CodeEditor } from './CodeEditor';
import { useLearnSummary, useNodeStatus, usePlugin, useProgressMap, useStepEvents } from './data';
import { InstallButton } from './install-parts';
import { readDraft, writeDraft } from './drafts';
import { CHECK_AFTER_MS, useActiveTime, useRunner } from './hooks';
import { AiSourceNote, AskLesson, CodeReview, ExplainBack, HelpLadder } from './LessonAi';
import { PagePreview } from './PagePreview';
import { MEDAL_NAME, MedalWin, type Win } from './medal-parts';
import { isPassed, lessonState } from './outline';
import { ChecksPanel, LessonMarkdown, NodeRunNote, OutputPanel } from './parts';
import { useLearnDark } from './theme';
import { HelpsChip } from './tracks-parts';

/** A CHECK event (a red run) is sent at most this often; typing runs checks many times. */
const CHECK_EVENT_EVERY_MS = 20_000;

const FILE_NAME: Record<string, string> = {
  sql: 'query.sql',
  mysql: 'query.sql',
  graphql: 'operation.graphql',
  javascript: 'code.js',
  html: HTML_FILE,
  css: CSS_FILE,
  typescript: 'tests.ts',
  tsx: 'tests.tsx',
  prisma: 'schema.prisma',
  proto: 'schema.proto',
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
  const local = useNodeStatus().data;
  const missingHere = nodePlugin && !!local && !local.plugins.some((p) => p.pluginId === pluginId);
  // A page plugin (HTML, CSS): the code is a web page, shown live beside the editor.
  const pagePlugin = plugin.manifest.runtime.kind === 'dom';
  // A step with medals (a daily mission): problem first, bronze, silver, gold (loop/medals.ts).
  const medals = isCode && step.medals;

  // A step due for review starts again from the starter and counts as a new try.
  const [reviewItem] = useState(() =>
    (summary.data?.review ?? []).find(
      (r) =>
        r.pluginId === pluginId &&
        r.stepId === step.key &&
        new Date(r.dueAt).getTime() <= Date.now(),
    ),
  );
  const reviewing = !!reviewItem;
  // A review asks a fresh variant of the step when the plugin ships some (docs/learn.md).
  const [variant] = useState(() =>
    reviewItem ? reviewVariant(step, reviewItem.repetitions) : null,
  );
  const shown = useMemo(() => withVariant(step, variant), [step, variant]);

  // A gold run starts from an empty editor; otherwise carry on where you were.
  const [goldRun] = useState(
    () => medals && !reviewItem && goldIsOpen(mine, summary.data?.today.date ?? ''),
  );
  const [code, setCode] = useState(() =>
    goldRun ? (shown.starter ?? '') : (readDraft(pluginId, step.key) ?? shown.starter ?? ''),
  );
  const [win, setWin] = useState<Win | null>(null);
  // Medal steps keep the idea folded until silver, or until asked (which counts as help).
  const [ideaOpen, setIdeaOpen] = useState(false);
  const medalTry = useRef({
    startedAt: null as number | null,
    fromScratch: code === (shown.starter ?? ''),
    idea: false,
    /** What this visit has sent: 0 nothing, 1 a pass, 2 a pass with the stretch goal. */
    sent: 0,
  });
  const reviewStart = useRef(false);
  const [run, setRun] = useState<CheckRun | null>(null);
  const [running, setRunning] = useState(false);
  const [passedNow, setPassedNow] = useState(false);
  // "I know this, test me": the idea and the help stay folded until the checks pass.
  const [testing, setTesting] = useState(false);
  const [sayOpen, setSayOpen] = useState(false);
  const [explainOpen, setExplainOpen] = useState(false);
  const [graded, setGraded] = useState(false);
  const lastCheckEvent = useRef(0);
  // How this try goes, for spaced review: red runs reported, hints, the solution.
  const attempt = useRef({ failedRuns: 0, hints: 0, solution: false });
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
        const result = await runner.check(shown, source);
        if (!result) return; // replaced by a newer run
        setRun(result);
        if (allPassed(result.checks)) {
          writeDraft(pluginId, step.key, null);
          const level = stretchPassed(result.checks) ? 2 : 1;
          if (medals && level > medalTry.current.sent) {
            // Each better pass in this visit is sent, so a later silver counts too.
            const t = medalTry.current;
            t.sent = level;
            setPassedNow(true);
            send(
              'PASS',
              {
                ms: clock.take(),
                contentHash: step.contentHash,
                attempt: { ...attempt.current },
                medal: {
                  stretch: level === 2,
                  helped: attempt.current.hints > 0 || attempt.current.solution || t.idea,
                  fromScratch: t.fromScratch,
                  seconds: t.startedAt ? Math.round((Date.now() - t.startedAt) / 1000) : 0,
                },
              },
              (reply) => {
                if (reply.won) setWin({ medal: reply.won, newBest: !!reply.newBest });
                else if (reply.newBest) setWin((w) => (w ? { ...w, newBest: true } : w));
              },
            );
          } else if (!medals && !passedNow) {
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
    [runner, isCode, step, pluginId, passedNow, send, clock, medals],
  );

  // A review starts from the starter, not the last code.
  useEffect(() => {
    if (reviewing && !reviewStart.current && shown.starter !== undefined) {
      reviewStart.current = true;
      setCode(shown.starter);
    }
  }, [reviewing, shown.starter]);

  // Checks run by themselves 0.7 s after typing stops (and once the runner is there).
  useEffect(() => {
    if (!runner || !isCode || nodePlugin) return;
    const timer = window.setTimeout(() => void check(code), CHECK_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [code, runner, isCode, nodePlugin, check]);

  const onChange = (next: string) => {
    medalTry.current.startedAt ??= Date.now();
    setCode(next);
    writeDraft(pluginId, step.key, next === shown.starter ? null : next);
  };

  // A page step's buffer is one file, or several after marker lines (as the Testing
  // and Next.js plugins have them): each gets a tab. The step's own files the
  // learner does not edit (the HTML a CSS step styles) are tabs to read.
  const pageFiles = useMemo(() => {
    if (!pagePlugin || !isCode) return null;
    const edited = splitPageFiles(code, defaultPageFile(shown)).map((f) => ({
      ...f,
      readOnly: false,
    }));
    const given = [HTML_FILE, CSS_FILE]
      .filter((name) => shown.extra[name] !== undefined && !edited.some((f) => f.name === name))
      .map((name) => ({ name, text: shown.extra[name]!, readOnly: true }))
      .concat((pageSource(shown, code).given ?? []).map((f) => ({ ...f, readOnly: true })));
    return [...edited, ...given].sort(
      (a, b) => Number(a.name !== HTML_FILE) - Number(b.name !== HTML_FILE),
    );
  }, [pagePlugin, isCode, code, shown]);
  const [openFile, setOpenFile] = useState<string | null>(null);
  const pageFile =
    pageFiles?.find((f) => f.name === openFile) ?? pageFiles?.find((f) => !f.readOnly) ?? null;
  const onFileChange = (text: string) => {
    if (!pageFiles || !pageFile || pageFile.readOnly) return;
    onChange(
      joinPageFiles(
        pageFiles
          .filter((f) => !f.readOnly)
          .map((f) => ({ name: f.name, text: f.name === pageFile.name ? text : f.text })),
      ),
    );
  };

  // A plugin hint or an Offerpath AI rung: both count for review, like a hint.
  const onHelp = () => {
    attempt.current.hints++;
    send('HINT', { ms: clock.take(), contentHash: step.contentHash });
  };

  const onSolutionShown = () => {
    attempt.current.solution = true;
    send('SOLUTION', { ms: clock.take(), contentHash: step.contentHash });
  };

  const testMe = () => {
    setTesting(true);
    void check(code);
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

  const lastOfLesson = lesson.steps.at(-1)?.key === step.key;
  const folded = testing && !passed;
  const silverNow = medals && run !== null && stretchPassed(run.checks);
  const ideaFolded = medals && !ideaOpen && !silverNow;
  const medal = mine?.medal ?? null;
  const openIdea = () => {
    medalTry.current.idea = true;
    setIdeaOpen(true);
  };
  // Reset: from the starter again, on a fresh clock (help already used still counts).
  const reset = () => {
    medalTry.current.fromScratch = true;
    setWin(null);
    onChange(shown.starter ?? '');
    medalTry.current.startedAt = null;
  };

  // Ctrl+J's assistant sees the lesson; it teaches and the API guards its answer.
  useAssistantScreen(
    'Learn lesson',
    useMemo(
      () =>
        [
          `${plugin.manifest.title} · ${lesson.title} · step ${stepIndex}: ${step.title}`,
          shown.task ? `Task: ${shown.task.slice(0, 600)}` : '',
          run && !run.passed
            ? `Red checks: ${run.checks
                .filter((c) => !c.ok)
                .map((c) => c.label)
                .join('; ')}`
            : '',
          passed ? 'The learner passed this step.' : '',
        ]
          .filter(Boolean)
          .join('\n'),
      [plugin.manifest.title, lesson.title, stepIndex, step.title, shown.task, run, passed],
    ),
  );

  return (
    <div className={`lp-step${pagePlugin && isCode ? ' has-preview' : ''}`}>
      <div className="lp-step-top">
        <nav className="lp-crumbs" aria-label="Breadcrumb">
          <LearnLink to={learnPaths.learn}>Learn</LearnLink>
          <span className="lp-faint">/</span>
          <LearnLink to={learnPaths.learnPlugin(pluginId)}>{plugin.manifest.title}</LearnLink>
          <span className="lp-faint">/</span>
          <span>{lesson.title}</span>
          <HelpsChip pluginId={pluginId} lessonId={lesson.id} />
        </nav>
        <div className="row items-center g4 t-small lp-muted wrap">
          {goldRun && medal !== 'GOLD' && (
            <Badge size="sm" variant="warning" icon="star">
              Gold run
            </Badge>
          )}
          {medal && (
            <Badge size="sm" className={`medal-${medal.toLowerCase()}`}>
              {MEDAL_NAME[medal]}
            </Badge>
          )}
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
              <strong>Review.</strong>{' '}
              {variant
                ? 'You found this step hard before. Here is the same idea on a new task; it comes back later, further apart, until it feels easy.'
                : 'You found this step hard before. Solve it again from the start; it comes back later, further apart, until it feels easy.'}
            </div>
          )}
          {isCode && !medals && !passed && !reviewing && !testing && (
            <div className="row g2 items-center wrap">
              <Button size="sm" variant="ghost" onClick={testMe}>
                I know this, test me
              </Button>
              <span className="t-caption lp-faint">
                Skip the reading: your code is checked now, and a pass counts the step as done.
              </span>
            </div>
          )}
          {ideaFolded && !folded ? (
            <div className="lp-help" role="note">
              <strong>Problem first.</strong> The checks run as you type: bronze when it works,
              silver for the stretch goal
              {goldRun ? ', gold for doing it again from an empty editor without help' : ''}.{' '}
              <button type="button" className="lp-link" onClick={openIdea}>
                Teach me the idea
              </button>
              {goldRun && medal !== 'GOLD' && (
                <span className="t-caption lp-faint">
                  {' '}
                  (then this run won&apos;t count for gold)
                </span>
              )}
            </div>
          ) : folded ? (
            <div className="lp-help" role="note">
              <strong>Test.</strong> Write it from what you know; the checks run as you type. Pass
              and the step is done.{' '}
              <button type="button" className="lp-link" onClick={() => setTesting(false)}>
                Show the lesson
              </button>
            </div>
          ) : (
            <>
              {stepIndex === 1 && lesson.concept && <LessonMarkdown content={lesson.concept} />}
              {step.concept && <LessonMarkdown content={step.concept} />}
              {step.interview && (
                <div className="lp-say">
                  <div className="row justify-between items-center g2 wrap">
                    <strong>Say this in the interview</strong>
                    <Button size="sm" variant="ghost" onClick={() => setSayOpen((o) => !o)}>
                      {sayOpen ? 'Close' : 'Practise saying it'}
                    </Button>
                  </div>
                  <p className="t-body" style={{ margin: 0 }}>
                    <InlineMarkdown content={step.interview.replace(/\n+/g, ' ')} />
                  </p>
                  {sayOpen && (
                    <ExplainBack plugin={plugin} lesson={lesson} step={step} mode="say-it" />
                  )}
                </div>
              )}
            </>
          )}

          {step.kind === 'predict' ? (
            <PredictStep step={step} onRight={markRead} />
          ) : step.kind === 'explain' ? (
            <div className="col g3">
              <ExplainBack
                plugin={plugin}
                lesson={lesson}
                step={step}
                mode="explain-back"
                onGraded={() => setGraded(true)}
              />
              <div className="row g2">
                <Button variant={graded ? 'primary' : 'ghost'} size="sm" onClick={markRead}>
                  {graded ? (next ? 'Done, next step' : 'Done') : 'Skip for now'}
                </Button>
              </div>
            </div>
          ) : !isCode ? (
            <div className="row g2">
              <Button variant="primary" onClick={markRead}>
                {next ? 'Done, next step' : 'Done'}
              </Button>
            </div>
          ) : (
            <>
              {shown.task && (
                <div className="col g2">
                  <strong className="t-small">Your task</strong>
                  <LessonMarkdown content={shown.task} />
                </div>
              )}
              <div aria-live="polite">{win && <MedalWin win={win} />}</div>
              {!folded && (
                <HelpLadder
                  plugin={plugin}
                  lesson={lesson}
                  step={shown}
                  code={code}
                  run={run}
                  passed={passed}
                  secondsOnStep={clock.secondsOpen}
                  onHelp={onHelp}
                  onSolutionShown={onSolutionShown}
                  onPutSolution={onChange}
                />
              )}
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
              {passed && passedNow && (
                <CodeReview plugin={plugin} lesson={lesson} step={shown} code={code} />
              )}
              {passed && lastOfLesson && (
                <div className="col g2">
                  {explainOpen ? (
                    <ExplainBack plugin={plugin} lesson={lesson} step={step} mode="explain-back" />
                  ) : (
                    <div className="row g2 items-center wrap">
                      <Button size="sm" variant="secondary" onClick={() => setExplainOpen(true)}>
                        Explain it back
                      </Button>
                      <span className="t-caption lp-faint">
                        Optional, about a minute: answer one interview question on this lesson.
                      </span>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
          {!folded && (
            <>
              <AskLesson
                plugin={plugin}
                lesson={lesson}
                step={shown}
                code={isCode ? code : null}
                run={run}
              />
              <AiSourceNote />
            </>
          )}
        </section>

        {isCode && (
          <section className="lp-work" aria-label="Editor and checks">
            <div className="row justify-between items-center g2 wrap">
              <div className="t-small lp-muted">
                {pageFile?.name ?? FILE_NAME[step.lang ?? ''] ?? 'code'} ·{' '}
                {plugin.manifest.offline
                  ? 'runs in the app, offline'
                  : nodePlugin && !runner
                    ? 'runs in the desktop app'
                    : 'runs on this computer'}
              </div>
              <div className="row g2">
                <Button size="sm" variant="secondary" onClick={reset}>
                  Reset
                </Button>
                <Button size="sm" variant="primary" onClick={() => void check(code)}>
                  Check · Ctrl+Enter
                </Button>
              </div>
            </div>
            {pageFiles && pageFile ? (
              <div className="lp-split">
                <div className="lp-split-code">
                  {pageFiles.length > 1 && (
                    <div className="lp-files" role="tablist" aria-label="Files of this step">
                      {pageFiles.map((f) => (
                        <button
                          key={f.name}
                          type="button"
                          role="tab"
                          aria-selected={f.name === pageFile.name}
                          onClick={() => setOpenFile(f.name)}
                        >
                          {f.name}
                          {f.readOnly && ' '}
                          {f.readOnly && <span className="lp-faint">· to read</span>}
                        </button>
                      ))}
                    </div>
                  )}
                  {/* One editor per file, so undo never crosses from one file into another. */}
                  <CodeEditor
                    key={pageFile.name}
                    value={pageFile.text}
                    lang={pageFileLang(pageFile.name)}
                    onChange={onFileChange}
                    onCheck={() => void check(code)}
                    readOnly={pageFile.readOnly}
                    label={
                      pageFile.readOnly
                        ? `${step.title}: ${pageFile.name} (to read)`
                        : `${step.title}: ${pageFile.name}`
                    }
                  />
                </div>
                <PagePreview
                  step={shown}
                  code={code}
                  tailwind={plugin.manifest.runtime.styles === 'tailwind'}
                />
              </div>
            ) : (
              <CodeEditor
                value={code}
                lang={step.lang}
                onChange={onChange}
                onCheck={() => void check(code)}
                label={`${step.title}: your code`}
              />
            )}
            {nodePlugin && !runner ? (
              <NodeRunNote />
            ) : missingHere ? (
              <div className="lp-checks" role="note" aria-label="Checks">
                <strong style={{ fontSize: 14 }}>
                  {plugin.manifest.title} isn&apos;t on this computer yet
                </strong>
                <p className="t-small lp-muted" style={{ margin: 0 }}>
                  Install it once to run your code here. Reading the lesson works without it.
                </p>
                <InstallButton pluginId={pluginId} size="sm">
                  Install on this computer
                </InstallButton>
              </div>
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
          {right && step.why && (
            <div className="mt2">
              <LessonMarkdown content={step.why} />
            </div>
          )}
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
