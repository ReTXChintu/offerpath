import Editor from '@monaco-editor/react';
import { Alert, Badge, Button, EmptyState, Icon } from '@offerpath/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { CodeBlock } from '../../components/CodeBlock';
import { InlineMarkdown, Markdown } from '../../components/Markdown';
import { learnPaths, useLearnNavigate } from '../../context';
import { MEDAL_NAME } from './MissionCard';
import { missionById } from './missions';
import { goldIsOpen, recordAttempt, type Medal } from './progress';
import { createWorkerRunner, type MissionRunner } from './runner';
import type { Mission, RunResult, TestResult } from './types';
import { useMissions } from './useMissions';

/** How long the keyboard rests before the code runs by itself. */
const RUN_AFTER_MS = 700;

interface Win {
  medal: Medal;
  newBest: boolean;
}

/**
 * One mission: the problem on the left, the editor on the right. There is no
 * start button and no lesson first: you type, and the checks light up by
 * themselves. Help is one click away and only costs the gold medal.
 */
export function MissionPage({ missionId, run }: { missionId: string; run?: MissionRunner }) {
  const mission = missionById(missionId);
  const navigate = useLearnNavigate();
  if (!mission) {
    return (
      <EmptyState
        icon="alert"
        title="This mission doesn't exist"
        description="It may have been replaced by a newer one."
        action={<Button onClick={() => navigate(learnPaths.today)}>Back to Today</Button>}
      />
    );
  }
  return <Workspace mission={mission} run={run} />;
}

function Workspace({ mission, run }: { mission: Mission; run?: MissionRunner }) {
  const navigate = useLearnNavigate();
  const { day, progress, update } = useMissions();
  const record = progress.records[mission.id];
  const goldRun = goldIsOpen(record, day);

  // A gold run starts empty; otherwise carry on where they were.
  const [opened] = useState(() => (goldRun ? mission.starter : (record?.draft ?? mission.starter)));
  const [code, setCode] = useState(opened);
  const [result, setResult] = useState<RunResult | null>(null);
  const [running, setRunning] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [hints, setHints] = useState(0);
  const [lesson, setLesson] = useState(false);
  const [win, setWin] = useState<Win | null>(null);

  const startedAt = useRef<number | null>(null);
  const fromScratch = useRef(opened === mission.starter);
  const helped = useRef(false);
  // The latest values for the run that a timer starts.
  const latest = useRef({ progress, day });
  latest.current = { progress, day };

  const worker = useMemo(() => (run ? null : createWorkerRunner()), [run]);
  useEffect(() => () => worker?.dispose(), [worker]);
  const runner = run ?? worker!.run;

  const check = useCallback(
    async (source: string) => {
      setRunning(true);
      setFailure(null);
      let outcome: RunResult | null;
      try {
        outcome = await runner(mission, source);
      } catch (e) {
        setRunning(false);
        setFailure(e instanceof Error ? e.message : String(e));
        return;
      }
      if (!outcome) return; // A newer version is running already.
      setRunning(false);
      setResult(outcome);

      const bronze = outcome.tests.length > 0 && outcome.tests.every((t) => t.passed);
      const before = latest.current.progress;
      const {
        progress: next,
        won,
        newBest,
      } = recordAttempt(
        before,
        mission.id,
        {
          bronze,
          silver: outcome.silver?.passed === true,
          helped: helped.current,
          fromScratch: fromScratch.current,
          seconds: startedAt.current ? Math.round((Date.now() - startedAt.current) / 1000) : 0,
        },
        latest.current.day,
      );
      next.records[mission.id] = { ...next.records[mission.id]!, draft: source };
      update(next);
      if (won) setWin({ medal: won, newBest });
      else if (newBest) setWin((w) => (w ? { ...w, newBest } : w));
    },
    [mission, runner, update],
  );

  // Run by itself once the keyboard rests, and once on opening saved work.
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      void check(code);
      return;
    }
    const timer = window.setTimeout(() => void check(code), RUN_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [code, check]);

  const edit = (value: string | undefined) => {
    startedAt.current ??= Date.now();
    setCode(value ?? '');
  };

  const startOver = () => {
    startedAt.current = null;
    fromScratch.current = true;
    setWin(null);
    setHints(0);
    setLesson(false);
    helped.current = false;
    setCode(mission.starter);
  };

  const medal = progress.records[mission.id]?.medal ?? null;
  const bronzeNow =
    result !== null && result.tests.length > 0 && result.tests.every((t) => t.passed);
  const silverNow = bronzeNow && result.silver?.passed === true;

  return (
    <div className="mission">
      <header className="mission-bar">
        <button
          type="button"
          className="icon-btn"
          onClick={() => navigate(learnPaths.today)}
          aria-label="Back to Today"
        >
          <Icon name="x" size={16} />
        </button>
        <div className="flex-1" style={{ minWidth: 0 }}>
          <h1 className="t-h4">{mission.title}</h1>
          <div className="t-caption">{mission.app}</div>
        </div>
        {goldRun && medal !== 'GOLD' ? (
          <Badge variant="warning" icon="star">
            Gold run
          </Badge>
        ) : null}
        {medal ? (
          <Badge className={`medal-${medal.toLowerCase()}`}>{MEDAL_NAME[medal]}</Badge>
        ) : null}
        <Button size="sm" variant="ghost" icon="refresh" onClick={startOver}>
          Start over
        </Button>
      </header>

      <div className="mission-body">
        <section className="mission-side" aria-label="The problem">
          <p className="mission-story">
            <InlineMarkdown content={mission.story} />
          </p>
          <p>
            <InlineMarkdown content={mission.task} />
          </p>

          <div aria-live="polite">{win ? <WinBanner win={win} mission={mission} /> : null}</div>

          <h2 className="t-h4 mt4 mb2">
            Bronze: make it work
            {running ? <span className="t-caption"> · checking…</span> : null}
          </h2>
          {failure ? (
            <Alert status="error" title="Your code couldn't be checked">
              {failure}
            </Alert>
          ) : null}
          {result?.loadError ? (
            <p className="mission-typo">Not valid yet: {result.loadError}</p>
          ) : null}
          <ul className="mission-checks">
            {mission.tests.map((t, i) => (
              <Check key={t.name} name={t.name} result={result?.tests[i] ?? null} />
            ))}
          </ul>

          <h2 className="t-h4 mt4 mb2">
            Silver: {mission.kind === 'FIX' ? 'fix all of it' : 'make it better'}
          </h2>
          <ul className="mission-checks">
            <Check
              name={mission.silver.goal}
              result={result?.silver ?? null}
              waiting={!bronzeNow}
              showTime={mission.silver.test.limitMs !== undefined}
            />
          </ul>

          <div className="row g2 wrap mt4">
            {!silverNow && hints < mission.hints.length ? (
              <Button
                size="sm"
                variant="secondary"
                icon="help"
                onClick={() => {
                  helped.current = true;
                  setHints((n) => n + 1);
                }}
              >
                {hints === 0 ? 'Give me a nudge' : 'A bigger hint'}
              </Button>
            ) : null}
            {!lesson && !silverNow ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  helped.current = true;
                  setLesson(true);
                }}
              >
                Teach me the idea
              </Button>
            ) : null}
          </div>
          {goldRun && medal !== 'GOLD' && hints === 0 && !lesson ? (
            <p className="t-caption mt2">
              Help is fine, but this run won&apos;t count for gold then.
            </p>
          ) : null}
          {mission.hints.slice(0, hints).map((hint) => (
            <p key={hint} className="mission-hint">
              <InlineMarkdown content={hint} />
            </p>
          ))}

          {lesson || silverNow ? (
            <div className="mission-lesson">
              <div className="t-eyebrow">The idea</div>
              <h2 className="t-h3 mb2">{mission.concept.name}</h2>
              <Markdown content={mission.concept.lesson} />
              <p className="t-small mt3">
                <strong>In an interview:</strong>{' '}
                <InlineMarkdown content={mission.concept.interview} />
              </p>
            </div>
          ) : null}
          {silverNow ? (
            <details className="mission-other">
              <summary>Compare with another solution</summary>
              <CodeBlock code={mission.solution} language="javascript" />
            </details>
          ) : null}
        </section>

        <section className="mission-editor" aria-label="Your code">
          <div className="flex-1" style={{ minHeight: 0 }}>
            <Editor
              height="100%"
              language="javascript"
              theme="vs-dark"
              value={code}
              onChange={edit}
              options={{
                fontSize: 14,
                fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                padding: { top: 14 },
                tabSize: 2,
                automaticLayout: true,
              }}
            />
          </div>
          {result && result.logs.length > 0 ? (
            <pre className="mission-logs" aria-label="Your console.log output">
              {result.logs.join('\n')}
            </pre>
          ) : null}
        </section>
      </div>
    </div>
  );
}

function Check({
  name,
  result,
  waiting = false,
  showTime = false,
}: {
  name: string;
  result: TestResult | null;
  waiting?: boolean;
  showTime?: boolean;
}) {
  const state = waiting || !result ? 'idle' : result.passed ? 'pass' : 'fail';
  return (
    <li className={`mission-check is-${state}`}>
      <span className="mission-light" aria-hidden="true" />
      <span className="flex-1" style={{ minWidth: 0 }}>
        <InlineMarkdown content={name} />
        <span className="sr-only">
          {state === 'pass' ? ': passed' : state === 'fail' ? ': not yet' : ': not checked yet'}
        </span>
        {state === 'fail' && result?.error ? <code>{result.error}</code> : null}
      </span>
      {state === 'pass' && showTime && result ? (
        <span className="t-caption">{(result.ms / 1000).toFixed(2)} s</span>
      ) : null}
    </li>
  );
}

const WIN_TEXT: Record<Medal, (m: Mission) => string> = {
  BRONZE: () => 'It works. Now look at silver: can your code do that too?',
  SILVER: (m) =>
    `You just used **${m.concept.name.toLowerCase()}**. Come back in three days for gold.`,
  GOLD: (m) => `From an empty editor, without help. **${m.concept.name}** is yours now.`,
};

function WinBanner({ win, mission }: { win: Win; mission: Mission }) {
  return (
    <div key={win.medal} className={`mission-win medal-${win.medal.toLowerCase()}`}>
      <span className="mission-medal" aria-hidden="true">
        <Icon name="star" size={22} />
      </span>
      <div>
        <div className="t-h3">{MEDAL_NAME[win.medal]}!</div>
        <InlineMarkdown content={WIN_TEXT[win.medal](mission)} />
        {win.newBest ? <div className="t-small">Your fastest time so far.</div> : null}
      </div>
    </div>
  );
}
