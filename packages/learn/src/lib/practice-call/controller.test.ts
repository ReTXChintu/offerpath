import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeConnector, type FakeSocket } from '../live/fakes';
import type {
  GradeInput,
  GradeResult,
  PracticeCallView,
  PracticeExchange,
  TranscriptionPasses,
} from '../practice-call';

import { FakeCallAudio } from './audio';
import { PracticeCallController, type PracticeCallControllerApi } from './controller';

const view = (over: Partial<PracticeCallView> = {}): PracticeCallView => ({
  id: 'c1',
  prepId: null,
  title: 'Practice call',
  status: 'ACTIVE',
  startedAt: '2026-12-24T10:00:00.000Z',
  endedAt: null,
  exchanges: [],
  summary: { answered: 0, unanswered: 0, averageScore: null, weakestTopics: [] },
  reviewPending: false,
  reviewIncomplete: false,
  ...over,
});

const LONG =
  'A closure is a function together with the variables of the scope it was created in, so it can still read and change them after that outer function has already returned to its caller.';

function exchange(n: number, input: GradeInput, graded: boolean): PracticeExchange {
  return {
    id: input.exchangeId ?? `x${n}`,
    order: n - 1,
    question: input.question,
    answer: input.answer,
    score: graded ? 7 : null,
    topic: graded ? 'JavaScript' : null,
    corrections: graded ? [{ quote: 'scope', problem: 'Vague.', better: 'Lexical scope.' }] : [],
    feedback: null,
    improvedAnswer: graded ? 'A closure keeps its lexical scope…' : null,
    prepQuestionId: null,
    createdAt: '2026-12-24T10:01:00.000Z',
  };
}

function setUp() {
  let passes = 0;
  const graded: GradeInput[] = [];
  let release: (() => void) | null = null;
  let hold = false;
  const api = {
    get: vi.fn(async () => view()),
    transcription: vi.fn(async (): Promise<TranscriptionPasses> => {
      passes++;
      const pass = (side: string) => ({
        clientSecret: `ek_${side}_${passes}`,
        expiresAt: '2026-12-24T10:10:00.000Z',
        model: 'gpt-transcribe',
        url: 'wss://api.openai.com/v1/realtime?intent=transcription',
      });
      return { friend: pass('friend'), you: pass('you') };
    }),
    grade: vi.fn(async (_id: string, input: GradeInput): Promise<GradeResult> => {
      graded.push(input);
      if (hold) await new Promise<void>((r) => (release = r));
      const words = input.answer.split(/\s+/).filter(Boolean).length;
      return { exchange: exchange(graded.length, input, words >= 25), gradeError: null };
    }),
    end: vi.fn(async () => view({ status: 'ENDED', endedAt: '2026-12-24T10:30:00.000Z' })),
  } satisfies PracticeCallControllerApi;
  const audio = new FakeCallAudio();
  const connect = fakeConnector();
  const c = new PracticeCallController({
    api,
    callId: 'c1',
    initial: view(),
    audio,
    connect,
    reconnectDelays: [1],
  });
  const socket = (side: 'friend' | 'you'): FakeSocket => {
    const s = connect.sockets.filter((x) => x.clientSecret.startsWith(`ek_${side}_`));
    return s[s.length - 1]!;
  };
  let item = 0;
  /** One turn on one side: spoken from `from` to `to` (ms of audio), then transcribed. */
  const say = (side: 'friend' | 'you', from: number, to: number, text: string) => {
    const id = `item_${++item}`;
    const s = socket(side);
    s.emit({ type: 'input_audio_buffer.speech_started', item_id: id, audio_start_ms: from });
    s.emit({ type: 'input_audio_buffer.speech_stopped', item_id: id, audio_end_ms: to });
    s.emit({ type: 'input_audio_buffer.committed', item_id: id });
    s.emit({ type: 'conversation.item.input_audio_transcription.delta', item_id: id, delta: text });
    s.emit({
      type: 'conversation.item.input_audio_transcription.completed',
      item_id: id,
      transcript: text,
    });
    return id;
  };
  return {
    c,
    api,
    audio,
    connect,
    socket,
    say,
    graded,
    holdGrades: () => (hold = true),
    releaseGrade: () => release?.(),
  };
}

/** Starts the call with the audio clock at 0 on both sides. */
async function started(t: ReturnType<typeof setUp>) {
  await t.c.start();
  t.audio.chunk('friend');
  t.audio.chunk('you');
}

describe('PracticeCallController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-24T10:00:00.000Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens one transcription session per side and streams each side to its own', async () => {
    const t = setUp();
    await t.c.start();
    expect(t.c.phase).toBe('live');
    expect(t.connect.sockets.map((s) => s.url)).toEqual([
      'wss://api.openai.com/v1/realtime?intent=transcription',
      'wss://api.openai.com/v1/realtime?intent=transcription',
    ]);
    t.audio.chunk('friend');
    t.audio.chunk('you');
    t.audio.chunk('you');
    expect(t.socket('friend').types()).toEqual(['input_audio_buffer.append']);
    expect(t.socket('you').types()).toEqual([
      'input_audio_buffer.append',
      'input_audio_buffer.append',
    ]);
    expect(t.c.levels.you).toBeGreaterThan(0);
    // A transcription session never answers.
    expect(t.socket('you').responseCreates()).toBe(0);
  });

  it('says plainly when this computer cannot hear a call', async () => {
    const t = setUp();
    t.audio.unsupported = 'Practice call needs Windows for now.';
    await t.c.start();
    expect(t.c.phase).toBe('idle');
    expect(t.c.error).toBe('Practice call needs Windows for now.');
    expect(t.connect.sockets).toHaveLength(0);
  });

  it('shows nothing for a question before the user has answered it', async () => {
    const t = setUp();
    await started(t);
    t.say('friend', 0, 3_000, 'What is a closure in JavaScript?');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(t.c.cards).toEqual([]);
    expect(t.api.grade).not.toHaveBeenCalled();
    expect(t.c.captions('friend').map((l) => l.text)).toEqual(['What is a closure in JavaScript?']);
  });

  it('grades a complete answer after ~2 s of silence, the user’s own words first', async () => {
    const t = setUp();
    await started(t);
    t.say('friend', 0, 3_000, 'What is a closure in JavaScript?');
    vi.setSystemTime(Date.now() + 15_000);
    t.say('you', 4_000, 14_000, LONG);
    // Not yet: the user may go on.
    expect(t.c.cards).toEqual([]);
    await vi.advanceTimersByTimeAsync(500);
    expect(t.c.cards).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_600);
    expect(t.graded).toHaveLength(1);
    expect(t.graded[0]).toMatchObject({
      question: 'What is a closure in JavaScript?',
      answer: LONG,
      speechMs: 10_000,
    });
    const [card] = t.c.cards;
    expect(card).toMatchObject({ answer: LONG, state: 'graded' });
    expect(card!.exchange?.score).toBe(7);
  });

  it('shows nothing during the call for silence, filler or a short answer', async () => {
    const t = setUp();
    await started(t);
    t.say('friend', 0, 3_000, 'Have you used Kafka?');
    t.say('you', 4_000, 5_000, 'Umm, okay.');
    t.say('friend', 7_000, 9_000, 'Then what about Docker?');
    t.say('you', 10_000, 11_000, 'Yes, a little.');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(t.c.cards).toEqual([]);
    expect(t.api.grade).not.toHaveBeenCalled();
  });

  it('grades the answer at once when the friend asks the next question', async () => {
    const t = setUp();
    await started(t);
    t.say('friend', 0, 3_000, 'What is a closure?');
    t.say('you', 3_500, 12_000, LONG);
    // The answer is still being given (the silence isn't 2 s yet) when the friend moves on.
    t.say('friend', 12_300, 14_000, 'Good. Now explain hoisting please.');
    await vi.advanceTimersByTimeAsync(0);
    expect(t.graded.map((g) => g.question)).toEqual(['What is a closure?']);
  });

  it('grades again, on the same card, when the user goes on answering', async () => {
    const t = setUp();
    await started(t);
    t.say('friend', 0, 3_000, 'What is a closure?');
    vi.setSystemTime(Date.now() + 15_000);
    t.say('you', 4_000, 14_000, LONG);
    await vi.advanceTimersByTimeAsync(2_100);
    expect(t.graded).toHaveLength(1);
    vi.setSystemTime(Date.now() + 5_000);
    t.say('you', 20_000, 23_000, 'For example a counter function.');
    await vi.advanceTimersByTimeAsync(3_000);
    expect(t.graded).toHaveLength(2);
    expect(t.graded[1]).toMatchObject({
      exchangeId: 'x1',
      answer: `${LONG} For example a counter function.`,
    });
    expect(t.c.cards).toHaveLength(1);
    expect(t.c.cards[0]!.answer).toBe(`${LONG} For example a counter function.`);
  });

  it("ignores the friend's voice leaking into the microphone", async () => {
    const t = setUp();
    await started(t);
    vi.setSystemTime(Date.now() + 20_000);
    t.say('friend', 0, 4_000, 'Tell me about the hardest bug you fixed last year');
    t.say('you', 200, 3_900, 'tell me about the hardest bug you fixed last year');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(t.api.grade).not.toHaveBeenCalled();
  });

  it('saves every question on End, without a card for unanswered ones, then ends', async () => {
    const t = setUp();
    await started(t);
    t.say('friend', 0, 3_000, 'Have you used Kafka?');
    t.say('friend', 5_000, 7_000, 'What is a closure?');
    vi.setSystemTime(Date.now() + 18_500);
    t.say('you', 8_000, 18_000, LONG);
    await t.c.end();
    expect(t.audio.stops).toBe(1);
    expect(t.graded).toEqual([
      expect.objectContaining({
        question: 'Have you used Kafka? What is a closure?',
        answer: LONG,
      }),
    ]);
    expect(t.c.cards).toEqual([]);
    expect(t.api.end).toHaveBeenCalledWith('c1');
    expect(t.c.phase).toBe('ended');
  });

  it('saves an unanswered question on End', async () => {
    const t = setUp();
    await started(t);
    t.say('friend', 0, 3_000, 'Have you used Kafka?');
    t.say('you', 4_000, 5_000, 'No.');
    t.say('friend', 7_000, 9_000, 'Explain event sourcing.');
    await t.c.end();
    expect(t.graded.map((g) => [g.question, g.answer])).toEqual([
      ['Have you used Kafka?', 'No.'],
      ['Explain event sourcing.', ''],
    ]);
  });

  it('waits for a grade on its way before ending', async () => {
    const t = setUp();
    await started(t);
    t.holdGrades();
    t.say('friend', 0, 3_000, 'What is a closure?');
    vi.setSystemTime(Date.now() + 15_000);
    t.say('you', 4_000, 14_000, LONG);
    await vi.advanceTimersByTimeAsync(2_100);
    expect(t.c.cards[0]!.state).toBe('checking');
    const ending = t.c.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.api.end).not.toHaveBeenCalled();
    t.releaseGrade();
    await ending;
    expect(t.api.end).toHaveBeenCalled();
    expect(t.graded).toHaveLength(1);
  });

  it('pauses and starts again with new connections', async () => {
    const t = setUp();
    await started(t);
    await t.c.pause();
    expect(t.c.phase).toBe('paused');
    expect(t.audio.on).toBe(false);
    expect(t.connect.sockets.every((s) => s.closed)).toBe(true);
    await t.c.start();
    expect(t.c.phase).toBe('live');
    expect(t.api.transcription).toHaveBeenCalledTimes(2);
    expect(t.connect.sockets).toHaveLength(4);
  });

  it('reconnects a side that dropped with a new pass', async () => {
    const t = setUp();
    await started(t);
    t.socket('you').drop();
    await vi.advanceTimersByTimeAsync(10);
    expect(t.api.transcription).toHaveBeenCalledTimes(2);
    expect(t.socket('you').clientSecret).toBe('ek_you_2');
    expect(t.c.reconnecting).toBeNull();
  });

  it("shows OpenAI's error word for word", async () => {
    const t = setUp();
    await started(t);
    t.socket('friend').emit({ type: 'error', error: { message: 'Invalid model' } });
    expect(t.c.banner).toBe('Invalid model');
  });
});
