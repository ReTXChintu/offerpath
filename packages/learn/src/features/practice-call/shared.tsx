import { Alert, Badge, Icon } from '@offerpath/ui';

import { learnPaths, LearnLink } from '../../context';

import type { PracticeCallStatus, PracticeExchange } from '../../lib/practice-call';
import { formatScore, scoreVariant } from '../interview-prep/shared';

export function CallStatusBadge({ status }: { status: PracticeCallStatus }) {
  return status === 'ACTIVE' ? (
    <Badge variant="info" size="sm">
      Live
    </Badge>
  ) : (
    <Badge variant="neutral" size="sm">
      Ended
    </Badge>
  );
}

export function ScoreBadge({ score }: { score: number | null }) {
  if (score === null) return null;
  return (
    <Badge variant={scoreVariant(score)} size="sm">
      {formatScore(score)}
    </Badge>
  );
}

/** The user's own answer: always first on a card. */
export function YourAnswer({ answer }: { answer: string }) {
  return (
    <div>
      <div className="kv-label mb1">Your answer</div>
      <div className="t-small prep-answer">{answer}</div>
    </div>
  );
}

/**
 * The grade under the user's answer: the corrections line by line, the
 * feedback, and the stronger answer (theirs, with the fixes).
 */
export function GradeDetail({ exchange }: { exchange: PracticeExchange }) {
  const feedback = exchange.feedback;
  return (
    <div className="col g3">
      {exchange.corrections.length > 0 ? (
        <div>
          <div className="kv-label mb1">Line by line</div>
          <ol className="prep-corrections" aria-label="Line by line">
            {exchange.corrections.map((c) => (
              <li key={c.quote}>
                <div className="t-small prep-correction-quote">&ldquo;{c.quote}&rdquo;</div>
                <div className="t-small">{c.problem}</div>
                <div className="t-small prep-correction-better">
                  <strong>Say instead:</strong> {c.better}
                </div>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      {feedback?.feedback ? (
        <div>
          <div className="kv-label mb1">Feedback</div>
          <div className="t-small">{feedback.feedback}</div>
        </div>
      ) : null}
      {feedback && feedback.missed.length > 0 ? (
        <div>
          <div className="kv-label mb1">Missed</div>
          <ul className="prep-points" aria-label="Missed">
            {feedback.missed.map((m) => (
              <li key={m} className="t-small">
                <Icon name="x" size={13} className="text-error" /> {m}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {exchange.improvedAnswer ? (
        <details className="prep-improved">
          <summary className="kv-label">A stronger answer (yours, with the fixes)</summary>
          <p className="t-small" style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>
            {exchange.improvedAnswer}
          </p>
        </details>
      ) : null}
    </div>
  );
}

/** A 0-1 level as a bar, for "Friend" and "You". */
export function LevelMeter({ label, level }: { label: string; level: number }) {
  const pct = Math.round(Math.max(0, Math.min(1, level)) * 100);
  return (
    <div className="pcall-meter">
      <span className="t-caption">{label}</span>
      <div
        className="pcall-meter-track"
        role="meter"
        aria-label={`${label} level`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div className="pcall-meter-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** No OpenAI key: both sides are written down with it. */
export function CallNeedsOpenAiKey({ reason }: { reason?: string | null }) {
  return (
    <Alert status="warning" title="Practice call needs your OpenAI key" className="mb3">
      {reason ?? 'Practice call writes down both sides of the call with your OpenAI key.'} Grading
      still runs on your laptop's Claude first.{' '}
      <LearnLink to={learnPaths.aiSettings}>Open Settings → AI</LearnLink>
    </Alert>
  );
}
