import { Button, CorrectionRows, ScoreChip } from '@offerpath/ui';
import { useState, type ReactNode } from 'react';

import { averageScore, correctionRows, isWeak, type PracticeReportItem } from './report';

/**
 * The report every way to practise ends with (docs/mock-interview.md, "One
 * report shape"): a line on how it went, then each question with your
 * answer, the score, line-by-line corrections, a stronger answer behind a
 * button and, for voice modes, how it came across. Weak answers say they
 * went to Review.
 */
export function PracticeReport({
  items,
  actions,
  empty = 'No questions yet.',
  label = 'Report',
}: {
  items: readonly PracticeReportItem[];
  /** Extra buttons under one item (add to the prep…). */
  actions?: (item: PracticeReportItem) => ReactNode;
  empty?: ReactNode;
  label?: string;
}) {
  if (items.length === 0) return <div className="t-small">{empty}</div>;
  const answered = items.filter((i) => i.answer !== null).length;
  const average = averageScore(items);
  const weak = items.filter(isWeak).length;
  return (
    <section className="practice-report" aria-label={label}>
      <p className="practice-report-summary t-small">
        {answered} of {items.length} answered
        {average !== null ? (
          <>
            {' · average '}
            <strong>{average}/10</strong>
          </>
        ) : null}
        {weak > 0
          ? ` · ${weak} under 6, sent to Review`
          : average !== null
            ? ' · nothing under 6'
            : ''}
      </p>
      <ol className="practice-report-list">
        {items.map((item, i) => (
          <li key={item.id}>
            <ReportItem item={item} number={i + 1} actions={actions?.(item)} />
          </li>
        ))}
      </ol>
    </section>
  );
}

/** One question of a report. Also the graded state of a workspace question. */
export function ReportItem({
  item,
  number,
  actions,
  headingLevel = 3,
}: {
  item: PracticeReportItem;
  number?: number;
  actions?: ReactNode;
  headingLevel?: 2 | 3;
}) {
  const [open, setOpen] = useState(false);
  const rows = correctionRows(item);
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <article className="report-item" aria-label={number ? `Question ${number}` : item.question}>
      <header className="report-item-head">
        <div style={{ minWidth: 0 }}>
          {item.topic ? <div className="t-eyebrow">{item.topic}</div> : null}
          <Heading className="report-item-question">{item.question}</Heading>
        </div>
        {item.score !== null ? (
          <ScoreChip score={item.score} />
        ) : (
          <span className="t-caption">
            {item.answer === null ? 'Not answered' : 'Not graded yet'}
          </span>
        )}
      </header>

      <div className="report-item-answer">
        <div className="t-eyebrow">Your answer</div>
        <p className="t-small">{item.answer ?? 'You didn’t answer this.'}</p>
      </div>

      {rows.length > 0 ? <CorrectionRows rows={rows} /> : null}

      {item.delivery.length > 0 ? (
        <ul className="report-item-delivery t-caption" aria-label="How it came across">
          {item.delivery.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      ) : null}

      <div className="row g2 wrap items-center">
        {item.strongerAnswer ? (
          <Button size="sm" variant="secondary" onClick={() => setOpen((v) => !v)}>
            {open ? 'Hide the stronger answer' : 'Show a stronger answer'}
          </Button>
        ) : null}
        {actions}
      </div>
      {open && item.strongerAnswer ? (
        <div className="report-item-stronger">
          <strong>A stronger answer, in your words</strong>
          <p className="t-small">{item.strongerAnswer}</p>
        </div>
      ) : null}
      {isWeak(item) ? (
        <p className="t-caption report-item-review">
          Under 6: Review brings this topic back tomorrow, when a Learn lesson teaches it.
        </p>
      ) : null}
    </article>
  );
}
