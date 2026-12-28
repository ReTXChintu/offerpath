import type { CorrectionRow } from '@offerpath/ui';

import type {
  MockInterviewView,
  MockReport,
  MockTurnView,
  PrepQuestionView,
} from '../../lib/interview-prep';
import type { PracticeExchange } from '../../lib/practice-call';
import type { RoomExchange } from '../../lib/practice-room/api';
import type { AnswerDelivery } from '../../lib/voice-interview/types';

/**
 * Every way to practise ends in the same report (docs/mock-interview.md,
 * "One report shape"): each question with the user's own answer, a score
 * out of 10, line-by-line corrections, a stronger answer and, where the
 * mode measured it, notes on delivery. Answers under 6 go to Review.
 */
export interface PracticeReportItem {
  id: string;
  question: string;
  /** The user's own words; null when they didn't answer. */
  answer: string | null;
  /** Out of 10; null while it isn't graded (or can't be). */
  score: number | null;
  /** What was said, what was wrong with it, what to say instead. */
  corrections: { quote: string; problem: string; better: string }[];
  /** The answer as a whole: what it covered, what it missed, what to say better. */
  notes: { good: string[]; missed: string[]; better: string[] };
  strongerAnswer: string | null;
  /** How it came across (pace, filler words, pauses), voice modes only. */
  delivery: string[];
  topic: string | null;
}

/** Answers scored under this go to Review (the API's `WEAK_ANSWER_SCORE`). */
export const WEAK_SCORE = 6;

export function isWeak(item: Pick<PracticeReportItem, 'score'>): boolean {
  return item.score !== null && item.score < WEAK_SCORE;
}

/** The average of the graded answers, one decimal; null when none is graded. */
export function averageScore(items: readonly Pick<PracticeReportItem, 'score'>[]): number | null {
  const graded = items.filter((i) => i.score !== null);
  if (graded.length === 0) return null;
  return Math.round((graded.reduce((s, i) => s + (i.score ?? 0), 0) / graded.length) * 10) / 10;
}

/** One answer's delivery, in short plain lines. */
export function deliveryNotes(d: AnswerDelivery | null | undefined): string[] {
  if (!d) return [];
  const out: string[] = [];
  if (d.wpm !== null) out.push(`Pace ${Math.round(d.wpm)} words a minute`);
  if (d.fillerCount > 0) {
    const top = Object.entries(d.fillers).sort((a, b) => b[1] - a[1])[0];
    out.push(
      top
        ? `${d.fillerCount} filler ${d.fillerCount === 1 ? 'word' : 'words'} (“${top[0]}” × ${top[1]})`
        : `${d.fillerCount} filler words`,
    );
  }
  if (d.pauseBeforeMs !== null && d.pauseBeforeMs >= 3000) {
    out.push(`Paused ${Math.round(d.pauseBeforeMs / 1000)} s before answering`);
  }
  out.push(`Answer ${formatSeconds(d.durationMs / 1000)}`);
  if (d.camera && d.camera.eyeContactPct !== null && d.camera.eyeContactPct !== undefined)
    out.push(`Eye contact ${Math.round(d.camera.eyeContactPct)}%`);
  return out;
}

function formatSeconds(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`;
}

/** A mock interview's report: each question the interviewer asked, with the answer that followed. */
export function fromMockInterview(view: MockInterviewView): PracticeReportItem[] {
  return view.report ? fromMockReport(view.id, view.report, view.turns) : [];
}

/** A mock report's questions, each with the candidate turn that answered it. */
export function fromMockReport(
  id: string,
  report: MockReport,
  turns: readonly MockTurnView[],
): PracticeReportItem[] {
  const ordered = [...turns].sort((a, b) => a.order - b.order);
  return report.questions.map((q) => {
    const answer = ordered.find((t) => t.speaker === 'CANDIDATE' && t.order > q.turnOrder);
    // The interviewer's judgement of the answer, where it wrote one.
    const judged = answer?.assessment?.note ?? '';
    const held =
      answer?.assessment?.verdict === 'STRONG' || answer?.assessment?.verdict === 'CORRECT';
    return {
      id: `mock-${id}-${q.turnOrder}`,
      question: q.question,
      answer: answer?.text ?? (q.answerSummary || null),
      score: q.score,
      corrections: (answer?.language?.corrections ?? []).map((c) => ({
        quote: c.original,
        problem: c.note,
        better: c.corrected,
      })),
      notes: {
        good: [...(q.wentWell ? [q.wentWell] : []), ...(judged && held ? [judged] : [])],
        missed: [],
        better: [
          ...(judged && !held ? [judged] : []),
          ...(q.couldBeBetter ? [q.couldBeBetter] : []),
        ],
      },
      strongerAnswer: q.strongerAnswer || null,
      delivery: deliveryNotes(answer?.delivery),
      topic: null,
    };
  });
}

/** A practice call's exchanges (the after-call review). */
export function fromCallExchanges(exchanges: readonly PracticeExchange[]): PracticeReportItem[] {
  return exchanges.map((e) => ({
    id: `call-${e.id}`,
    question: e.question,
    answer: e.answer.trim() ? e.answer : null,
    score: e.score,
    corrections: e.corrections ?? [],
    notes: {
      good: e.feedback?.covered ?? [],
      // Not answered: what a strong answer covers, after the call only.
      missed: e.answer.trim() ? (e.feedback?.missed ?? []) : (e.feedback?.keyPoints ?? []),
      better: e.corrections?.length ? [] : (e.feedback?.mistakes ?? []),
    },
    strongerAnswer: e.improvedAnswer,
    delivery: [],
    topic: e.topic,
  }));
}

/** A practice room's exchanges (the review after the room). */
export function fromRoomExchanges(exchanges: readonly RoomExchange[]): PracticeReportItem[] {
  return exchanges.map((e) => ({
    id: `room-${e.id}`,
    question: e.question,
    answer: e.answer.trim() ? e.answer : null,
    score: e.score,
    corrections: e.corrections ?? [],
    notes: {
      good: e.covered ?? [],
      missed: e.missed ?? [],
      better: e.corrections?.length ? [] : (e.mistakes ?? []),
    },
    strongerAnswer: e.improvedAnswer,
    delivery: [],
    topic: e.topic || null,
  }));
}

/** A prep's own questions, as answered in the workspace. */
export function fromPrepQuestion(q: PrepQuestionView): PracticeReportItem {
  const f = q.feedback;
  return {
    id: `prep-${q.id}`,
    question: q.question,
    answer: q.answer,
    score: q.score,
    corrections: f?.corrections ?? [],
    notes: {
      good: f?.covered ?? [],
      missed: f?.missed ?? [],
      better: f?.corrections?.length ? [] : (f?.mistakes ?? []),
    },
    strongerAnswer: f?.improvedAnswer ?? null,
    delivery: [],
    topic: q.topic || null,
  };
}

/**
 * The rows `CorrectionRows` shows: each line that was said wrong (struck,
 * with the better line) after what was covered (✓), then what to say
 * better (~) and what was missing (✗).
 */
export function correctionRows(item: PracticeReportItem): CorrectionRow[] {
  return [
    ...item.notes.good.map((text) => ({ verdict: 'good' as const, text })),
    ...item.corrections.map((c) => ({
      verdict: 'better' as const,
      text: c.quote,
      fix: c.better,
      note: c.problem,
    })),
    ...item.notes.better.map((text) => ({ verdict: 'better' as const, text })),
    ...item.notes.missed.map((text) => ({ verdict: 'wrong' as const, text, note: 'Not said' })),
  ];
}
