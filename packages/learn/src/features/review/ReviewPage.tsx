import {
  gradePreview,
  inDays,
  REVIEW_SOURCES,
  type ReviewGradeChoice,
  type ReviewSource,
} from '@offerpath/playgrounds';
import { Alert, Button, PageLayout, SidePanel, Spinner, StepProgress } from '@offerpath/ui';
import { useEffect, useMemo, useState } from 'react';

import { describeError } from '../../components/AiOffline';
import { InlineMarkdown } from '../../components/Markdown';
import { LearnLink, learnPaths, useLearnNavigate } from '../../context';
import { useCatalogue } from '../learn/data';
import { prose } from '../learn/LessonAi';
import { LessonMarkdown } from '../learn/parts';
import { useLearnDark } from '../learn/theme';

import {
  dueLabel,
  showCard,
  SOURCE_NAME,
  useGradeCard,
  useRemoveCard,
  useReviewQueue,
  type ShownCard,
} from './data';

const GRADES: { choice: ReviewGradeChoice; label: string; key: string }[] = [
  { choice: 'missed', label: 'Missed', key: '1' },
  { choice: 'almost', label: 'Almost', key: '2' },
  { choice: 'got-it', label: 'Got it', key: '3' },
];

/**
 * `/review`: one Review queue for every mistake (docs/learn.md "The Review
 * queue"): red checks and weak steps from lessons, low prep answers, mock
 * interview corrections, explain-it-back gaps, weak practice answers and
 * the old Recall cards. Due cards one at a time, an upcoming interview's
 * first; each shows where it came from and opens the place to retry it.
 */
export function ReviewPage() {
  useLearnDark();
  const queue = useReviewQueue();
  const plugins = useCatalogue();
  const [filter, setFilter] = useState<ReviewSource | 'all'>('all');
  // The sitting is fixed once it starts: a graded card dropping out of the
  // refetched queue must not skip the one after it.
  const [sitting, setSitting] = useState<ShownCard[] | null>(null);
  const [index, setIndex] = useState(0);
  const [gotIt, setGotIt] = useState(0);

  const shown = useMemo(
    () =>
      (queue.data?.cards ?? [])
        .map((c) => showCard(c, plugins))
        .filter((c): c is ShownCard => c !== null),
    [queue.data, plugins],
  );
  const now = Date.now();
  const due = shown.filter((c) => new Date(c.view.dueAt).getTime() <= now);
  const later = shown.filter((c) => new Date(c.view.dueAt).getTime() > now);
  const filtered = filter === 'all' ? due : due.filter((c) => c.view.source === filter);

  // Frozen on first sight (state set during render: the derived-state pattern).
  if (sitting === null && queue.data && filtered.length > 0) setSitting(filtered);
  const ids = sitting ?? [];
  const current = ids[index];

  const restart = (next: ReviewSource | 'all' = filter) => {
    setFilter(next);
    setSitting(null);
    setIndex(0);
    setGotIt(0);
  };

  const counts = queue.data?.bySource;
  const minutes = due.length * 2;

  return (
    <PageLayout
      className="lp-page"
      eyebrow="Learn"
      title="Review"
      subtitle="Every mistake comes back here, timed so it sticks: red checks, weak answers, mock corrections and explain-it-back gaps. Interview topics come first."
      actions={
        queue.data ? (
          <span className="lp-stat">
            <span>
              <strong>{due.length} due</strong>
              <span>{due.length ? `about ${minutes} min` : 'nothing due now'}</span>
            </span>
          </span>
        ) : null
      }
      side={
        <>
          <SidePanel eyebrow="Where cards come from" title="Due now by source">
            <ul className="lp-plain col g1" aria-label="Due by source">
              {REVIEW_SOURCES.map((s) => (
                <li key={s} className="lp-row">
                  <span>{SOURCE_NAME[s]}</span>
                  <span className="lp-faint">{counts?.[s] ?? 0}</span>
                </li>
              ))}
            </ul>
          </SidePanel>
          <SidePanel eyebrow="Coming back" title={`${later.length} later`}>
            {later.length ? (
              <ul className="lp-plain col g1" aria-label="Coming back later">
                {later.slice(0, 12).map((c) => (
                  <li key={c.view.id} className="lp-row">
                    <span style={{ minWidth: 0 }}>{prose(c.title)}</span>
                    <span className="lp-faint">{dueLabel(c.view.dueAt, now)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="t-small lp-muted" style={{ margin: 0 }}>
                Nothing scheduled after today.
              </p>
            )}
          </SidePanel>
        </>
      }
    >
      <div className="row g2 wrap" role="group" aria-label="Show cards from">
        <button
          type="button"
          className="lp-filter"
          aria-pressed={filter === 'all'}
          onClick={() => restart('all')}
        >
          All · {due.length}
        </button>
        {REVIEW_SOURCES.filter((s) => (counts?.[s] ?? 0) > 0).map((s) => (
          <button
            key={s}
            type="button"
            className="lp-filter"
            aria-pressed={filter === s}
            onClick={() => restart(s)}
          >
            {SOURCE_NAME[s]} · {counts?.[s] ?? 0}
          </button>
        ))}
      </div>

      {queue.isLoading ? (
        <div className="row g2 items-center lp-muted">
          <Spinner /> Loading your reviews…
        </div>
      ) : queue.error ? (
        <Alert
          status="warning"
          title="Your reviews didn't load"
          actions={
            <Button size="sm" variant="secondary" onClick={() => void queue.refetch()}>
              Try again
            </Button>
          }
        >
          {describeError(queue.error)}
        </Alert>
      ) : current ? (
        <ReviewCardPlayer
          key={current.view.id}
          card={current}
          position={index + 1}
          total={ids.length}
          onDone={(got) => {
            if (got) setGotIt((n) => n + 1);
            setIndex((i) => i + 1);
          }}
        />
      ) : ids.length > 0 ? (
        <div className="lp-card lp-review-done" role="status">
          <h2>Reviews done</h2>
          <p className="t-body lp-muted" style={{ margin: 0 }}>
            {gotIt} of {ids.length} got it. The ones you missed come back tomorrow.
          </p>
          <div>
            <Button variant="secondary" onClick={() => restart()}>
              Check for more
            </Button>
          </div>
        </div>
      ) : (
        <div className="lp-card lp-review-done">
          <h2>Nothing due for review</h2>
          <p className="t-body lp-muted" style={{ margin: 0 }}>
            Every mistake comes back here: a red check or a hint in a lesson, a prep answer under
            6/10, a weak answer in a mock interview, a gap in explain it back.
          </p>
          <div>
            <LearnLink to={learnPaths.learn} className="btn btn-secondary">
              Go to Learn
            </LearnLink>
          </div>
        </div>
      )}
    </PageLayout>
  );
}

/** One card: the question, "Show the answer", then Missed / Almost / Got it. */
export function ReviewCardPlayer({
  card,
  position,
  total,
  onDone,
}: {
  card: ShownCard;
  position: number;
  total: number;
  onDone: (gotIt: boolean) => void;
}) {
  const navigate = useLearnNavigate();
  const grade = useGradeCard();
  const remove = useRemoveCard();
  const [shown, setShown] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [result, setResult] = useState<{ correct: boolean; correctIndex: number } | null>(null);
  const c = card.view.card;
  const options = c?.options?.length ? c.options : null;
  const preview = gradePreview(card.view, new Date());

  const send = (choice: ReviewGradeChoice) =>
    grade.mutate(
      { id: card.view.id, grade: choice },
      { onSuccess: () => onDone(choice === 'got-it') },
    );

  // Space shows the answer; 1, 2 and 3 grade it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      if (card.byStep || options || grade.isPending) return;
      if (!shown && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        setShown(true);
      } else if (shown) {
        const g = GRADES.find((x) => x.key === e.key);
        if (g) send(g.choice);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <article className="lp-card lp-review-card" aria-label={`Review card ${position} of ${total}`}>
      <div className="row justify-between items-center g3 wrap">
        <span className="lp-source">{card.sourceLabel}</span>
        <StepProgress current={position - 1} total={total} label={`Card ${position} of ${total}`} />
      </div>
      <h2>{prose(card.title)}</h2>
      {/* A recall question's code is what it asks about; any other text is guarded. */}
      <div className="lp-review-prompt">
        <LessonMarkdown
          content={card.view.source === 'recall' ? card.prompt : prose(card.prompt)}
        />
      </div>

      {card.byStep ? (
        <>
          {c?.note ? <p className="t-small lp-muted">{prose(c.note)}</p> : null}
          <p className="t-small lp-muted" style={{ margin: 0 }}>
            This one is a lesson step: it starts again from the starter, and passing it moves the
            card further out.
          </p>
          <div className="row g2 wrap">
            <Button variant="primary" onClick={() => card.retry && navigate(card.retry.path)}>
              {card.retry?.label ?? 'Do the step again'}
            </Button>
            <Button variant="ghost" onClick={() => onDone(false)}>
              Skip for now
            </Button>
          </div>
        </>
      ) : options ? (
        <>
          <div className="col g2" role="group" aria-label="Choices">
            {options.map((o, i) => (
              <button
                key={o}
                type="button"
                className={`lp-choice${result && i === result.correctIndex ? ' is-right' : ''}${result && picked === i && !result.correct ? ' is-wrong' : ''}`}
                disabled={!!result || grade.isPending}
                onClick={() => {
                  setPicked(i);
                  grade.mutate(
                    { id: card.view.id, choice: i },
                    {
                      onSuccess: (r) =>
                        setResult({ correct: !!r.correct, correctIndex: r.correctIndex ?? -1 }),
                    },
                  );
                }}
              >
                <span>
                  <InlineMarkdown content={o} />
                </span>
              </button>
            ))}
          </div>
          {result ? (
            <div className="col g2">
              <strong role="status">{result.correct ? 'Right.' : 'Not this time.'}</strong>
              {/* The question's own explanation, shown once it is answered. */}
              {c?.explanation ? <LessonMarkdown content={c.explanation} /> : null}
              <div>
                <Button variant="primary" onClick={() => onDone(result.correct)}>
                  Next card
                </Button>
              </div>
            </div>
          ) : null}
        </>
      ) : !shown ? (
        <>
          <p className="t-small lp-muted" style={{ margin: 0 }}>
            Say your answer out loud or in your head first. Then check it.
          </p>
          <div>
            <Button variant="primary" onClick={() => setShown(true)}>
              Show the answer
            </Button>
          </div>
        </>
      ) : (
        <>
          <section className="lp-review-answer" aria-label="Answer">
            <div className="lp-eyebrow">Answer</div>
            <p className="t-body" style={{ margin: 0 }}>
              {c?.answer ? prose(c.answer) : 'Compare with what you know, then grade yourself.'}
            </p>
            {c?.note ? <p className="t-small lp-muted">{prose(c.note)}</p> : null}
            {c?.said ? (
              <p className="t-small lp-muted" style={{ margin: 0 }}>
                What you said then: “{c.said}”
              </p>
            ) : null}
          </section>
          <div className="row g2 wrap" role="group" aria-label="How did it go?">
            {GRADES.map((g) => (
              <Button
                key={g.choice}
                variant={g.choice === 'got-it' ? 'primary' : 'secondary'}
                loading={grade.isPending && grade.variables?.grade === g.choice}
                disabled={grade.isPending}
                onClick={() => send(g.choice)}
                title={`Key ${g.key}`}
              >
                {g.label} · {inDays(preview[g.choice])}
              </Button>
            ))}
          </div>
        </>
      )}

      {grade.error ? <Alert status="error">{describeError(grade.error)}</Alert> : null}
      <div className="row g3 wrap lp-review-foot">
        {card.retry && !card.byStep ? (
          <LearnLink to={card.retry.path}>{card.retry.label}</LearnLink>
        ) : null}
        {c?.lesson && !card.byStep ? (
          <LearnLink
            to={learnPaths.learnLesson(c.lesson.pluginId, c.lesson.lessonId, c.lesson.stepId)}
          >
            Practise it in Learn: {c.lesson.name}
          </LearnLink>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          loading={remove.isPending}
          onClick={() => remove.mutate(card.view.id, { onSuccess: () => onDone(false) })}
        >
          Remove this card
        </Button>
      </div>
    </article>
  );
}
