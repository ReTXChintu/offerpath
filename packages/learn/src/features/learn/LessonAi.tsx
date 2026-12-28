import { enforceNoCodeInProse } from '@offerpath/ai/policy';
import type { CheckRun, Lesson, Plugin, Step } from '@offerpath/playgrounds';
import { Button, Textarea } from '@offerpath/ui';
import type { HintKind } from '@offerpath/types';
import { useMemo, useRef, useState, type FormEvent } from 'react';

import { CodeBlock } from '../../components/CodeBlock';
import { RequestError } from '../../components/AiOffline';
import { SpeakButton } from '../../components/SpeakButton';
import { LearnLink, learnPaths } from '../../context';

import {
  explainQuestion,
  firstFailure,
  isCapReached,
  stepContext,
  useAskLesson,
  useExplain,
  useLearnAi,
  useReviewCode,
  useTutor,
  type ExplainMode,
  type ExplainReply,
  type LineCorrection,
  type ReviewReply,
} from './ai';
import { hintText, nextAiRung, solutionGate } from './help';
import { LessonMarkdown } from './parts';

/**
 * Offerpath AI on a lesson step (design Lesson.dc.html, plan section 5):
 * the help ladder, Ask about this lesson, Review my code, Explain it back
 * and Practise saying it. Every answer is prose: the API puts each one
 * through the tutor policy's guard, and the solution is the plugin's file.
 */

/**
 * The API guards every answer; the page guards it again before showing it,
 * so a policy slip on either side still shows no code.
 */
export const prose = (text: string) => enforceNoCodeInProse('HINT', text).text;

const RUNG_LABEL: Partial<Record<HintKind, string>> = {
  EXPLAIN_ERROR: 'Why the check is red',
  HINT: 'A bigger hint',
  SHOW_APPROACH: 'The approach, in steps',
};

/** "Offerpath AI" with what it said, as in the design. */
export function AiAnswer({
  title,
  text,
  testId,
}: {
  title?: string;
  text: string;
  testId?: string;
}) {
  return (
    <div className="lp-ai" data-testid={testId ?? 'ai-answer'}>
      <strong className="lp-ai-title">Offerpath AI{title ? ` · ${title}` : ''}</strong>
      <LessonMarkdown content={prose(text)} />
    </div>
  );
}

/** A failed AI call: the cap, the offline desktop, or the error itself. */
function AiError({ error }: { error: unknown }) {
  if (!error) return null;
  if (isCapReached(error)) {
    return (
      <div className="lp-help" role="alert">
        {(error as Error).message}
      </div>
    );
  }
  return <RequestError error={error} />;
}

/** Where Offerpath AI runs right now, and the cap when it is on the OpenAI key. */
export function AiSourceNote() {
  const ai = useLearnAi();
  const view = ai.data;
  if (!view) return null;
  if (view.source === 'desktop') {
    return (
      <span className="t-caption lp-faint">Offerpath AI runs on your laptop&apos;s Claude.</span>
    );
  }
  if (view.source === 'openai') {
    const left = Math.max(0, view.cap - view.usedToday);
    return (
      <span className="t-caption lp-faint">
        Your laptop is away: Offerpath AI uses your OpenAI key, {view.usedToday} of {view.cap} today
        {left === 0 ? ' (limit reached; change it in Settings → AI)' : ''}.
      </span>
    );
  }
  return null;
}

interface HelpProps {
  plugin: Plugin;
  lesson: Lesson;
  step: Step;
  code: string;
  run: CheckRun | null;
  passed: boolean;
  secondsOnStep: () => number;
  /** A rung was used (plugin hint or AI): counts for review and progress. */
  onHelp: () => void;
  onSolutionShown: () => void;
  onPutSolution: (code: string) => void;
}

/**
 * "Stuck? Help comes one step at a time": the plugin's hints, Explain the
 * red check, more AI rungs, then the solution behind the escalation gate.
 */
export function HelpLadder({
  plugin,
  lesson,
  step,
  code,
  run,
  passed,
  secondsOnStep,
  onHelp,
  onSolutionShown,
  onPutSolution,
}: HelpProps) {
  const pluginId = plugin.manifest.id;
  const tutor = useTutor(pluginId, step.key);
  const [hintsOpen, setHintsOpen] = useState(0);
  const [answers, setAnswers] = useState<{ kind: HintKind; text: string }[]>([]);
  const [solutionOpen, setSolutionOpen] = useState(false);
  const [gateReason, setGateReason] = useState<string | null>(null);
  const failure = firstFailure(run?.checks);
  const given = answers.map((a) => a.kind);
  const more = nextAiRung(given);
  const ctx = useMemo(() => stepContext(plugin, lesson, step), [plugin, lesson, step]);

  const hints = useMemo(
    () => step.hints.slice(0, hintsOpen).map((_, i) => hintText(step.hints, i)),
    [step.hints, hintsOpen],
  );

  const openHint = () => {
    setHintsOpen((n) => Math.min(step.hints.length, n + 1));
    onHelp();
  };

  const ask = (kind: HintKind) => {
    tutor.mutate(
      {
        kind,
        step: ctx,
        code,
        failedCheck: failure,
        priorHints: [
          ...hints.map(
            (h, i) => ({ kind: i === 0 ? 'SMALL_HINT' : 'HINT', response: h.text }) as const,
          ),
          ...answers.map((a) => ({ kind: a.kind, response: a.text })),
        ],
      },
      {
        onSuccess: (reply) => {
          const text = reply.question ? `${reply.message}\n\n${reply.question}` : reply.message;
          setAnswers((list) => [...list, { kind, text }]);
          onHelp();
        },
      },
    );
  };

  const openSolution = (confirmed: boolean) => {
    const gate = solutionGate({
      passed,
      hintsOpened: hintsOpen,
      secondsOnStep: secondsOnStep(),
      confirmed,
      aiRungs: given,
    });
    if (!gate.allowed) {
      setGateReason(gate.reason);
      return;
    }
    setGateReason(null);
    setSolutionOpen(true);
    if (!passed) onSolutionShown();
  };

  const explained = given.includes('EXPLAIN_ERROR');
  let n = 1;
  return (
    <div className="col g3">
      <strong className="t-small">Stuck? Help comes one step at a time</strong>
      <div className="row g2 wrap">
        {hintsOpen < step.hints.length && (
          <Button size="sm" variant="secondary" onClick={openHint}>
            {hintsOpen === 0 ? `${n++} · Hint` : `${n++} · Another hint`}
          </Button>
        )}
        {!passed && !explained && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => ask('EXPLAIN_ERROR')}
            disabled={!failure || tutor.isPending}
            loading={tutor.isPending && tutor.variables?.kind === 'EXPLAIN_ERROR'}
            title={failure ? undefined : 'Every check passes: nothing to explain.'}
          >
            {`${n++} · Explain the red check`}
          </Button>
        )}
        {!passed && more && (hintsOpen > 0 || answers.length > 0) && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => ask(more)}
            disabled={tutor.isPending}
            loading={tutor.isPending && tutor.variables?.kind === more}
          >
            {`${n++} · ${more === 'SHOW_APPROACH' ? 'Show the approach' : 'A bigger hint'}`}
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
      {answers.map((a, i) => (
        <AiAnswer key={i} title={RUNG_LABEL[a.kind]} text={a.text} />
      ))}
      <AiError error={tutor.error} />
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
            <Button size="sm" variant="secondary" onClick={() => onPutSolution(step.solution!)}>
              Put it in the editor
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** "Ask about this lesson": a short conversation that teaches, never solves. */
export function AskLesson({
  plugin,
  lesson,
  step,
  code,
  run,
}: {
  plugin: Plugin;
  lesson: Lesson;
  step: Step;
  code: string | null;
  run: CheckRun | null;
}) {
  const askLesson = useAskLesson(plugin.manifest.id, step.key);
  const [question, setQuestion] = useState('');
  const [thread, setThread] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const ctx = useMemo(() => stepContext(plugin, lesson, step), [plugin, lesson, step]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const q = question.trim();
    if (!q || askLesson.isPending) return;
    const failures = (run?.checks ?? [])
      .filter((c) => !c.ok)
      .slice(0, 5)
      .map((c) => firstFailure([c])!);
    askLesson.mutate(
      { step: ctx, question: q, code, failedChecks: failures, history: thread.slice(-8) },
      {
        onSuccess: (reply) => {
          setThread((t) => [
            ...t,
            { role: 'user', content: q },
            { role: 'assistant', content: reply.answer },
          ]);
          setQuestion('');
        },
      },
    );
  };

  return (
    <section className="lp-ai col g2" aria-label="Ask about this lesson">
      <strong className="lp-ai-title">Offerpath AI · Ask about this lesson</strong>
      {thread.map((m, i) =>
        m.role === 'user' ? (
          <p key={i} className="t-small lp-muted" style={{ margin: 0 }}>
            You: {m.content}
          </p>
        ) : (
          <div key={i} data-testid="ask-answer">
            <LessonMarkdown content={prose(m.content)} />
          </div>
        ),
      )}
      <form className="row g2 items-end wrap" onSubmit={submit}>
        <Textarea
          aria-label="Your question about this lesson"
          placeholder="Why a window function and not GROUP BY? What does this check mean?"
          rows={2}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          style={{ flex: '1 1 240px' }}
        />
        <Button type="submit" size="sm" variant="secondary" loading={askLesson.isPending}>
          Ask
        </Button>
      </form>
      <span className="t-caption lp-faint">
        It explains the idea and what to look at next. It won&apos;t write your answer.
      </span>
      <AiError error={askLesson.error} />
    </section>
  );
}

function Corrections({ lines, codeQuotes }: { lines: LineCorrection[]; codeQuotes?: boolean }) {
  if (!lines.length) return null;
  return (
    <ol className="col g2" style={{ margin: 0, paddingLeft: 18 }} aria-label="Line by line">
      {lines.map((l, i) => (
        <li key={i} className="col g1" data-testid="correction">
          {codeQuotes ? <code className="t-code">{l.quote}</code> : <q>{l.quote}</q>}
          <span className="t-small">{prose(l.problem)}</span>
          <span className="t-small" style={{ color: 'var(--success)' }}>
            Better: {prose(l.better)}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** After a pass: Offerpath AI reviews the code line by line, in words. */
export function CodeReview({
  plugin,
  lesson,
  step,
  code,
}: {
  plugin: Plugin;
  lesson: Lesson;
  step: Step;
  code: string;
}) {
  const review = useReviewCode(plugin.manifest.id, step.key);
  const [result, setResult] = useState<ReviewReply | null>(null);
  const ctx = useMemo(() => stepContext(plugin, lesson, step), [plugin, lesson, step]);
  if (!result) {
    return (
      <div className="col g2">
        <div className="row g2">
          <Button
            size="sm"
            variant="secondary"
            loading={review.isPending}
            onClick={() =>
              review.mutate(
                { step: ctx, code, solution: step.solution ?? null },
                { onSuccess: setResult },
              )
            }
          >
            Review my code
          </Button>
        </div>
        <AiError error={review.error} />
      </div>
    );
  }
  return (
    <div className="lp-ai col g2" data-testid="code-review">
      <strong className="lp-ai-title">Offerpath AI · Review of your code</strong>
      <p className="t-body" style={{ margin: 0 }}>
        {prose(result.summary)}
      </p>
      <Corrections lines={result.lines} codeQuotes />
      {!result.lines.length && <span className="t-small">Nothing to change. Clean.</span>}
    </div>
  );
}

function GradeView({ grade }: { grade: ExplainReply }) {
  return (
    <div className="lp-ai col g2" data-testid="explain-grade">
      <strong className="lp-ai-title">Offerpath AI · {grade.score} / 10</strong>
      {grade.covered.length > 0 && (
        <span className="t-small">Covered: {grade.covered.join('; ')}</span>
      )}
      {grade.missed.length > 0 && (
        <span className="t-small">Missed: {grade.missed.join('; ')}</span>
      )}
      <Corrections lines={grade.corrections} />
      <p className="t-body" style={{ margin: 0 }}>
        {prose(grade.feedback)}
      </p>
      {grade.strongerAnswer && (
        <div className="lp-say">
          <strong>Say it like this</strong>
          <p className="t-body" style={{ margin: 0 }}>
            {prose(grade.strongerAnswer)}
          </p>
        </div>
      )}
      {grade.review && (
        <span className="t-caption">
          This comes back in <LearnLink to={learnPaths.review}>Review</LearnLink> tomorrow.
        </span>
      )}
    </div>
  );
}

/**
 * Explain it back (after a lesson) and Practise saying it (the "Say this in
 * the interview" block): speak or type, then it is graded line by line.
 */
export function ExplainBack({
  plugin,
  lesson,
  step,
  mode,
  onGraded,
}: {
  plugin: Plugin;
  lesson: Lesson;
  step: Step;
  mode: ExplainMode;
  onGraded?: (grade: ExplainReply) => void;
}) {
  const explain = useExplain(plugin.manifest.id, step.key);
  const box = useRef<HTMLTextAreaElement | null>(null);
  const [answer, setAnswer] = useState('');
  const [spoken, setSpoken] = useState(false);
  const [grade, setGrade] = useState<ExplainReply | null>(null);
  const { question, keyPoints } = useMemo(
    () => explainQuestion(lesson, step, mode),
    [lesson, step, mode],
  );
  const ctx = useMemo(() => stepContext(plugin, lesson, step), [plugin, lesson, step]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!answer.trim()) return;
    explain.mutate(
      { step: ctx, mode, question, keyPoints, answer: answer.trim(), spoken },
      {
        onSuccess: (reply) => {
          setGrade(reply);
          onGraded?.(reply);
        },
      },
    );
  };

  return (
    <form
      className="col g2"
      onSubmit={submit}
      aria-label={mode === 'say-it' ? 'Practise saying it' : 'Explain it back'}
    >
      <strong className="t-small">{question}</strong>
      <Textarea
        ref={box}
        aria-label="Your answer"
        rows={3}
        value={answer}
        placeholder={
          mode === 'say-it' ? 'Say it out loud, or type it.' : 'Speak or type, about a minute.'
        }
        onChange={(e) => setAnswer(e.target.value)}
      />
      <div className="row g2 wrap items-center">
        <SpeakButton
          target={box}
          context={question}
          onText={(text) => {
            setSpoken(true);
            setAnswer((a) => (a.trim() ? `${a.trim()} ${text}` : text));
          }}
        />
        <Button type="submit" size="sm" variant="primary" loading={explain.isPending}>
          {grade ? 'Grade it again' : 'Grade my answer'}
        </Button>
      </div>
      <AiError error={explain.error} />
      {grade && <GradeView grade={grade} />}
    </form>
  );
}
