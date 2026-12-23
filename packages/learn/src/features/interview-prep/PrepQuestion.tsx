import { Alert, Badge, Button, Card, Field, Icon, Textarea } from '@offerpath/ui';
import { useRef, useState } from 'react';

import { describeError } from '../../components/AiOffline';
import { appendSpoken, SpeakButton } from '../../components/SpeakButton';
import { ApiError, isAiUnavailable } from '../../lib/api';
import { useAnswerPrepQuestion, type PrepQuestionView } from '../../lib/interview-prep';

import { formatScore, kindLabel, scoreVariant } from './shared';

/** When nothing can grade an answer right now: the laptop is off and no key is saved. */
export const GRADING_UNAVAILABLE =
  'Your laptop is offline and no OpenAI key is saved, so this answer cannot be graded right now. Try again when your laptop is online, or add a key in Settings → AI.';

function answerError(error: unknown): string {
  if (isAiUnavailable(error)) {
    // The server says why (offline, or the OpenAI key was refused).
    const detail = error instanceof ApiError ? error.problem.detail : undefined;
    return detail && !detail.startsWith('AI runs on your desktop') ? detail : GRADING_UNAVAILABLE;
  }
  return describeError(error);
}

/**
 * One practice question: answer it, then see the score, what was covered
 * and missed, the feedback and the key points. Can be answered again.
 */
export function PrepQuestionCard({
  prepId,
  question,
  number,
}: {
  prepId: string;
  question: PrepQuestionView;
  number: number;
}) {
  const answer = useAnswerPrepQuestion(prepId);
  const answered = question.answeredAt !== null && question.score !== null;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  // The answer is there to read, but behind a tap: trying first is the practice.
  const [reveal, setReveal] = useState(false);

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    answer.mutate(
      { questionId: question.id, answer: text },
      {
        onSuccess: () => {
          setOpen(false);
          setDraft('');
        },
      },
    );
  };

  return (
    <Card className="prep-question" role="group" aria-label={`Question ${number}`}>
      <div className="row items-start justify-between g3">
        <div className="row items-center g2 wrap">
          <span className="t-caption">Q{number}</span>
          <Badge size="sm">{kindLabel(question.kind)}</Badge>
          {question.topic ? (
            <span className="chip chip-sm" title="Topic">
              {question.topic}
            </span>
          ) : null}
          <span className="t-caption" title="Difficulty, 1 to 5">
            Difficulty {question.difficulty}/5
          </span>
        </div>
        {answered ? (
          <Badge variant={scoreVariant(question.score!)} title="Score out of 10">
            Score {formatScore(question.score)}
          </Badge>
        ) : null}
      </div>

      <div className="t-body mt3 prep-question-text">{question.question}</div>

      {answered && !open ? <Graded question={question} /> : null}

      {!answered && reveal && !open ? <KeyPoints points={question.keyPoints ?? []} /> : null}

      {open ? (
        <div className="col g3 mt4">
          <Field
            label="Your answer"
            hint="Say it or write it as you would in the interview. Speak types what you say."
          >
            <Textarea
              ref={box}
              rows={7}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={6_000}
              autoFocus
            />
          </Field>
          {answer.error ? (
            <Alert status={isAiUnavailable(answer.error) ? 'warning' : 'error'}>
              {answerError(answer.error)}
            </Alert>
          ) : null}
          <div className="row items-center g2 wrap">
            <Button
              variant="primary"
              icon="send"
              loading={answer.isPending}
              disabled={draft.trim().length === 0}
              onClick={submit}
            >
              {answer.isPending ? 'Grading…' : 'Submit answer'}
            </Button>
            <SpeakButton
              target={box}
              context={question.question}
              disabled={answer.isPending}
              onText={(spoken) => setDraft((d) => appendSpoken(d, spoken))}
            />
            <Button
              variant="ghost"
              disabled={answer.isPending}
              onClick={() => {
                setOpen(false);
                answer.reset();
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="row g2 mt4">
          <Button
            size="sm"
            variant={answered ? 'secondary' : 'primary'}
            icon={answered ? 'refresh' : 'pencil'}
            onClick={() => {
              setDraft(answered ? (question.answer ?? '') : '');
              setOpen(true);
            }}
          >
            {answered ? 'Answer again' : 'Answer'}
          </Button>
          {!answered && (question.keyPoints?.length ?? 0) > 0 ? (
            <Button size="sm" variant="ghost" onClick={() => setReveal((r) => !r)}>
              {reveal ? 'Hide the answer' : 'Show the answer'}
            </Button>
          ) : null}
        </div>
      )}
    </Card>
  );
}

function Graded({ question }: { question: PrepQuestionView }) {
  const feedback = question.feedback;
  return (
    <div className="col g3 mt4">
      {question.answer ? (
        <div>
          <div className="kv-label mb1">Your answer</div>
          <div className="t-small prep-answer">{question.answer}</div>
        </div>
      ) : null}
      {feedback?.corrections && feedback.corrections.length > 0 ? (
        <div>
          <div className="kv-label mb1">Line by line</div>
          <ol className="prep-corrections" aria-label="Line by line">
            {feedback.corrections.map((c) => (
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
      {feedback?.improvedAnswer ? (
        <details className="prep-improved">
          <summary className="kv-label">A stronger answer (yours, with the fixes)</summary>
          <p className="t-small" style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>
            {feedback.improvedAnswer}
          </p>
        </details>
      ) : null}
      {feedback?.mistakes && feedback.mistakes.length > 0 && !feedback.corrections?.length ? (
        <div>
          <div className="kv-label mb1">Mistakes to fix</div>
          <ul className="prep-points" aria-label="Mistakes">
            {feedback.mistakes.map((m) => (
              <li key={m} className="t-small">
                <Icon name="x" size={13} className="text-error" /> {m}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {feedback?.feedback ? (
        <div>
          <div className="kv-label mb1">Feedback</div>
          <div className="t-small">{feedback.feedback}</div>
        </div>
      ) : null}
      <div className="grid grid-halves g3">
        <div>
          <div className="kv-label mb1">Covered</div>
          {feedback && feedback.covered.length > 0 ? (
            <ul className="prep-points" aria-label="Covered">
              {feedback.covered.map((point) => (
                <li key={point} className="t-small">
                  <Icon name="check" size={13} className="text-success" /> {point}
                </li>
              ))}
            </ul>
          ) : (
            <div className="t-caption">Nothing yet.</div>
          )}
        </div>
        <div>
          <div className="kv-label mb1">Missed</div>
          {feedback && feedback.missed.length > 0 ? (
            <ul className="prep-points" aria-label="Missed">
              {feedback.missed.map((point) => (
                <li key={point} className="t-small">
                  <Icon name="x" size={13} className="text-error" /> {point}
                </li>
              ))}
            </ul>
          ) : (
            <div className="t-caption">Nothing missed.</div>
          )}
        </div>
      </div>
      {question.keyPoints && question.keyPoints.length > 0 ? (
        <KeyPoints points={question.keyPoints} />
      ) : null}
    </div>
  );
}

/** What a strong answer covers. Behind "Show the answer" until the user has tried. */
function KeyPoints({ points }: { points: string[] }) {
  return (
    <div className="mt3">
      <div className="kv-label mb1">What a strong answer covers</div>
      <ul className="bullets" aria-label="Key points">
        {points.map((point) => (
          <li key={point} className="t-small">
            {point}
          </li>
        ))}
      </ul>
    </div>
  );
}
