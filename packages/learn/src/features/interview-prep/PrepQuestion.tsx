import { Alert, Button, Field, Textarea } from '@offerpath/ui';
import { useRef, useState } from 'react';

import { describeError } from '../../components/AiOffline';
import { appendSpoken, SpeakButton } from '../../components/SpeakButton';
import { ApiError, isAiUnavailable } from '../../lib/api';
import { useAnswerPrepQuestion, type PrepQuestionView } from '../../lib/interview-prep';
import { ReportItem } from '../practice-report/PracticeReport';
import { fromPrepQuestion } from '../practice-report/report';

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
 * One question in the workspace's Questions tab: answer it (typed or
 * spoken), then the same report as every way to practise: the score, your
 * answer corrected line by line, and "Show a stronger answer". An answer
 * under 6 sends its topic's Learn lesson to Review.
 */
export function PrepQuestionPane({
  prepId,
  question,
  eyebrow,
  onNext,
}: {
  prepId: string;
  question: PrepQuestionView;
  eyebrow?: string;
  onNext?: () => void;
}) {
  const answer = useAnswerPrepQuestion(prepId);
  const answered = question.answeredAt !== null && question.score !== null;
  const [editing, setEditing] = useState(!answered);
  const [draft, setDraft] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  // What a strong answer covers is there to read, but behind a tap: trying first is the practice.
  const [reveal, setReveal] = useState(false);
  const sent = answer.data?.review ?? [];

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    answer.mutate(
      { questionId: question.id, answer: text },
      {
        onSuccess: () => {
          setEditing(false);
          setDraft('');
        },
      },
    );
  };

  return (
    <section className="workspace-question" aria-label="Question">
      {answered && !editing ? (
        <>
          {eyebrow ? <div className="t-small">{eyebrow}</div> : null}
          <ReportItem item={fromPrepQuestion(question)} headingLevel={2} />
          <div className="row g2 wrap">
            <Button
              variant="secondary"
              icon="refresh"
              onClick={() => {
                setDraft(question.answer ?? '');
                setEditing(true);
              }}
            >
              Answer again
            </Button>
            {onNext ? (
              <Button variant="primary" onClick={onNext}>
                Next question
              </Button>
            ) : null}
          </div>
          {sent.length > 0 ? (
            <p className="t-small" role="status" style={{ margin: 0 }}>
              Sent to Review: {sent.map((s) => s.name).join(', ')}. It comes back tomorrow.
            </p>
          ) : null}
        </>
      ) : (
        <>
          {eyebrow ? <div className="t-small">{eyebrow}</div> : null}
          <h2 className="t-h2 workspace-question-title">{question.question}</h2>
          <Field
            label="Your answer"
            hint="Say it or write it as you would in the interview. Speak types what you say."
          >
            <Textarea
              ref={box}
              rows={8}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={6_000}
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
              {answer.isPending ? 'Grading…' : 'Grade my answer'}
            </Button>
            <SpeakButton
              target={box}
              context={question.question}
              disabled={answer.isPending}
              onText={(spoken) => setDraft((d) => appendSpoken(d, spoken))}
            />
            {answered ? (
              <Button
                variant="ghost"
                disabled={answer.isPending}
                onClick={() => {
                  setEditing(false);
                  answer.reset();
                }}
              >
                Cancel
              </Button>
            ) : (question.keyPoints?.length ?? 0) > 0 ? (
              <Button variant="ghost" onClick={() => setReveal((r) => !r)}>
                {reveal ? 'Hide the answer' : 'Show the answer'}
              </Button>
            ) : null}
          </div>
          {!answered && reveal ? <KeyPoints points={question.keyPoints ?? []} /> : null}
        </>
      )}
    </section>
  );
}

/** What a strong answer covers. Behind "Show the answer" until the user has tried. */
function KeyPoints({ points }: { points: string[] }) {
  return (
    <div>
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
