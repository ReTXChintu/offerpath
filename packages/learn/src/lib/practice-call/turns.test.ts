import { describe, expect, it } from 'vitest';

import {
  answerReady,
  answerText,
  isEcho,
  longEnough,
  nextCheckAt,
  pairTurns,
  questionText,
  realWords,
  speechMs,
  wordContainment,
  type CallTurn,
} from './turns';

let n = 0;
const turn = (
  side: CallTurn['side'],
  start: number,
  end: number | null,
  text: string,
  done = true,
): CallTurn => ({ side, id: `t${++n}`, start, end, text, done });

const LONG =
  'A closure is a function together with the variables of the scope it was created in, so it can still read and change them after that outer function has already returned to its caller.';

describe('how long an answer must be', () => {
  it('counts real words only', () => {
    expect(realWords('Um, okay, so basically a hash map, haan')).toBe(4);
    expect(realWords('')).toBe(0);
  });

  it('needs ~25 real words or ~10 s of speech with some words in it', () => {
    expect(longEnough(LONG, 3_000)).toBe(true);
    expect(longEnough('A hash map.', 4_000)).toBe(false);
    expect(longEnough('A hash map.', 10_000)).toBe(true);
    expect(longEnough('umm okay hmm', 30_000)).toBe(false);
  });
});

describe('answerReady', () => {
  const base = {
    text: LONG,
    speechMs: 8_000,
    lastSpeechEnd: 10_000,
    busy: false,
    closed: false,
    now: 11_000,
  };

  it('waits for ~2 s of silence after a long enough answer', () => {
    expect(answerReady(base)).toBe(false);
    expect(nextCheckAt(base)).toBe(12_000);
    expect(answerReady({ ...base, now: 12_000 })).toBe(true);
  });

  it('is ready at once when the friend asks the next question', () => {
    expect(answerReady({ ...base, closed: true })).toBe(true);
  });

  it('is never ready while the user speaks or their words are still coming', () => {
    expect(answerReady({ ...base, busy: true, now: 60_000 })).toBe(false);
    expect(nextCheckAt({ ...base, busy: true })).toBeNull();
  });

  it('is never ready for silence, filler or a short answer', () => {
    expect(answerReady({ ...base, text: '', lastSpeechEnd: null, now: 60_000 })).toBe(false);
    expect(answerReady({ ...base, text: 'umm okay', speechMs: 12_000, now: 60_000 })).toBe(false);
    expect(answerReady({ ...base, text: 'Yes I have.', speechMs: 2_000, closed: true })).toBe(
      false,
    );
    expect(nextCheckAt({ ...base, text: 'Yes I have.', speechMs: 2_000 })).toBeNull();
  });
});

describe('isEcho', () => {
  it("drops a mic turn that is the friend's voice through the speakers", () => {
    const friend = turn(
      'friend',
      1_000,
      5_000,
      'Tell me about your last project and your role in it',
    );
    const mic = turn('you', 1_200, 4_900, 'tell me about your last project and your role');
    expect(isEcho(mic, [friend], 6_000)).toBe(true);
  });

  it('keeps the user talking over the friend with their own words', () => {
    const friend = turn('friend', 1_000, 5_000, 'Tell me about your last project');
    const mic = turn('you', 1_200, 4_900, 'Sorry, could you repeat that please?');
    expect(isEcho(mic, [friend], 6_000)).toBe(false);
  });

  it('keeps an answer that only repeats words after the question', () => {
    const friend = turn('friend', 1_000, 3_000, 'What is a closure?');
    const mic = turn('you', 4_000, 8_000, 'A closure is a function with its scope');
    expect(isEcho(mic, [friend], 9_000)).toBe(false);
    expect(wordContainment('a b c', 'a b')).toBeCloseTo(2 / 3);
  });
});

describe('pairTurns', () => {
  it('pairs each answer with the question before it, joining same-side turns', () => {
    const turns = [
      turn('you', 0, 500, 'Hi, can you hear me?'),
      turn('friend', 1_000, 2_000, 'Okay, first question.'),
      turn('friend', 2_200, 4_000, 'What is a closure?'),
      turn('you', 5_000, 8_000, 'A closure is a function'),
      turn('friend', 8_100, 8_400, 'mm'),
      turn('you', 8_500, 12_000, 'with the scope it was made in.'),
      turn('friend', 13_000, 15_000, 'Now, what is hoisting?'),
      turn('you', 16_000, 18_000, 'Hoisting moves declarations up.'),
    ];
    const blocks = pairTurns(turns, 20_000);
    expect(blocks).toHaveLength(2);
    expect(questionText(blocks[0]!)).toBe('Okay, first question. What is a closure?');
    expect(answerText(blocks[0]!)).toBe('A closure is a function with the scope it was made in.');
    expect(speechMs(blocks[0]!)).toBe(6_500);
    expect(questionText(blocks[1]!)).toBe('Now, what is hoisting?');
    expect(answerText(blocks[1]!)).toBe('Hoisting moves declarations up.');
  });

  it('sorts by start time, whatever order the transcripts arrived in', () => {
    const blocks = pairTurns(
      [
        turn('you', 3_000, 6_000, 'Answer one.'),
        turn('friend', 7_000, 9_000, 'Question two?'),
        turn('friend', 0, 2_000, 'Question one?'),
      ],
      10_000,
    );
    expect(blocks.map(questionText)).toEqual(['Question one?', 'Question two?']);
    expect(answerText(blocks[0]!)).toBe('Answer one.');
    expect(blocks[1]!.answer).toEqual([]);
  });

  it('treats a long friend turn still being transcribed as the next question, but not a short one', () => {
    const answer = turn('you', 3_000, 6_000, 'Answer one.');
    const pendingLong = turn('friend', 7_000, 9_000, '', false);
    const pendingShort = turn('friend', 7_000, 7_400, '', false);
    expect(pairTurns([turn('friend', 0, 2_000, 'Q1?'), answer, pendingLong], 9_500)).toHaveLength(
      2,
    );
    expect(pairTurns([turn('friend', 0, 2_000, 'Q1?'), answer, pendingShort], 9_500)).toHaveLength(
      1,
    );
  });

  it('leaves echo out of the answer', () => {
    const blocks = pairTurns(
      [
        turn('friend', 0, 3_000, 'Explain the event loop in Node'),
        turn('you', 100, 2_900, 'explain the event loop in node'),
        turn('you', 4_000, 9_000, 'Node runs callbacks from a queue on one thread.'),
      ],
      10_000,
    );
    expect(answerText(blocks[0]!)).toBe('Node runs callbacks from a queue on one thread.');
  });
});
