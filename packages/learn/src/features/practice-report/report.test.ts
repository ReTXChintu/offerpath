import { describe, expect, it } from 'vitest';

import type { MockInterviewView, PrepQuestionView } from '../../lib/interview-prep';
import type { PracticeExchange } from '../../lib/practice-call';
import type { RoomExchange } from '../../lib/practice-room/api';

import {
  averageScore,
  correctionRows,
  deliveryNotes,
  fromCallExchanges,
  fromMockInterview,
  fromPrepQuestion,
  fromRoomExchanges,
  isWeak,
  WEAK_SCORE,
  type PracticeReportItem,
} from './report';

const KEYS: (keyof PracticeReportItem)[] = [
  'id',
  'question',
  'answer',
  'score',
  'corrections',
  'notes',
  'strongerAnswer',
  'delivery',
  'topic',
];

const correction = { quote: 'it is fast', problem: 'Vague.', better: 'Under 50 ms on a hit.' };

describe('one report shape for every way to practise', () => {
  const call = fromCallExchanges([
    {
      id: 'x1',
      order: 0,
      question: 'What is a cache?',
      answer: 'A store; it is fast.',
      score: 4,
      topic: 'Caching',
      corrections: [correction],
      feedback: { covered: ['Names Redis'], missed: ['Expiry'], mistakes: [], feedback: null },
      improvedAnswer: 'A cache keeps hot data close.',
      prepQuestionId: null,
      createdAt: '',
    } satisfies PracticeExchange,
  ]);
  const room = fromRoomExchanges([
    {
      id: 'e1',
      order: 0,
      question: 'Indexes?',
      answer: '',
      topic: 'SQL',
      keyPoints: [],
      hintShown: false,
      score: null,
      corrections: [],
      mistakes: [],
      covered: [],
      missed: [],
      feedback: null,
      improvedAnswer: 'A B-tree.',
      prepQuestionId: null,
      createdAt: '',
      answeredAt: null,
      gradedAt: null,
    } satisfies RoomExchange,
  ]);
  const prep = fromPrepQuestion({
    id: 'q1',
    order: 0,
    kind: 'TECHNICAL',
    topic: 'Node.js',
    question: 'Event loop?',
    difficulty: 3,
    keyPoints: null,
    answer: 'It loops.',
    score: 8,
    feedback: { covered: ['Phases'], missed: [], feedback: '', improvedAnswer: 'Six phases.' },
    answeredAt: '',
  } satisfies PrepQuestionView);
  const mock = fromMockInterview({
    id: 'm1',
    report: {
      questions: [
        {
          turnOrder: 0,
          question: 'Introduce yourself',
          answerSummary: '',
          score: 5,
          wentWell: 'Named the stack.',
          couldBeBetter: 'One project.',
          strongerAnswer: 'I build payment APIs.',
        },
      ],
    },
    turns: [
      { id: 't0', order: 0, speaker: 'INTERVIEWER', text: 'Tell me about yourself.' },
      {
        id: 't1',
        order: 1,
        speaker: 'CANDIDATE',
        text: 'I has worked on APIs.',
        language: {
          ok: false,
          corrections: [{ original: 'I has', corrected: 'I have', note: 'Verb.' }],
        },
        assessment: { verdict: 'PARTIAL', note: 'Too general.' },
        delivery: {
          atMs: 0,
          durationMs: 75_000,
          speechMs: 60_000,
          pauseBeforeMs: 4_000,
          longestPauseMs: null,
          words: 150,
          wpm: 150,
          fillers: { um: 3 },
          fillerCount: 3,
          camera: null,
        },
      },
    ],
  } as unknown as MockInterviewView);

  it('every mode gives the same fields', () => {
    for (const item of [...call, ...room, prep, ...mock]) {
      expect(Object.keys(item).sort()).toEqual([...KEYS].sort());
    }
  });

  it('keeps the answer, score, corrections and stronger answer of each mode', () => {
    expect(call[0]).toMatchObject({
      answer: 'A store; it is fast.',
      score: 4,
      strongerAnswer: 'A cache keeps hot data close.',
    });
    expect(correctionRows(call[0]!)).toEqual([
      { verdict: 'good', text: 'Names Redis' },
      { verdict: 'better', text: 'it is fast', fix: 'Under 50 ms on a hit.', note: 'Vague.' },
      { verdict: 'wrong', text: 'Expiry', note: 'Not said' },
    ]);
    expect(room[0]).toMatchObject({ answer: null, score: null, strongerAnswer: 'A B-tree.' });
    expect(prep).toMatchObject({ answer: 'It loops.', score: 8, strongerAnswer: 'Six phases.' });
    expect(mock[0]).toMatchObject({
      question: 'Introduce yourself',
      answer: 'I has worked on APIs.',
      score: 5,
      corrections: [{ quote: 'I has', better: 'I have', problem: 'Verb.' }],
      notes: { good: ['Named the stack.'], better: ['Too general.', 'One project.'] },
    });
  });

  it('adds delivery notes for voice answers', () => {
    expect(mock[0]!.delivery).toEqual([
      'Pace 150 words a minute',
      '3 filler words (“um” × 3)',
      'Paused 4 s before answering',
      'Answer 1 min 15 s',
    ]);
    expect(deliveryNotes(null)).toEqual([]);
  });

  it('weak means graded under 6, as the API sends to Review', () => {
    expect(WEAK_SCORE).toBe(6);
    expect(isWeak({ score: 5.9 })).toBe(true);
    expect(isWeak({ score: 6 })).toBe(false);
    expect(isWeak({ score: null })).toBe(false);
    expect(averageScore([{ score: 4 }, { score: 7 }, { score: null }])).toBe(5.5);
    expect(averageScore([{ score: null }])).toBeNull();
  });
});
