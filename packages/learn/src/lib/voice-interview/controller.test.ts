import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  NOTHING_HEARD,
  spokenText,
  VoiceTurnController,
  type AnswerToSend,
  type VoiceControllerDeps,
  type VoiceState,
  type VoiceTurn,
} from './controller';
import { FakeRecorder, FakeVoice } from './fakes';
import { SilenceDetector } from './silence';

const opening: VoiceTurn = {
  id: 't0',
  speaker: 'INTERVIEWER',
  kind: 'OPENING',
  text: 'Hi! **Tell me** about yourself.',
};

function setup(over: Partial<VoiceControllerDeps> = {}) {
  let clock = 0;
  const voice = new FakeVoice();
  const recorder = new FakeRecorder();
  const sent: AnswerToSend[] = [];
  const states: VoiceState[] = [];
  const transcribe = vi.fn(async () => 'Um, I build React apps at Acme, basically.');
  const deps: VoiceControllerDeps = {
    voice,
    recorder,
    transcribe,
    send: async (answer) => {
      sent.push(answer);
    },
    camera: (from, to) => ({
      samples: Math.round((to - from) / 250),
      faceVisiblePct: 100,
      eyeContactPct: 70,
      uprightPct: 90,
      smilePct: 20,
      fidgetMoments: 0,
      faceTouches: 0,
      longestFlatMs: 1_000,
      framing: 'GOOD',
      light: 'GOOD',
      timeline: [],
    }),
    now: () => clock,
    onState: (s) => states.push(s),
    ...over,
  };
  const controller = new VoiceTurnController(deps);
  /** Advances the clock and feeds one loudness reading. */
  const tick = (ms: number, level: number) => {
    clock += ms;
    recorder.level(level);
  };
  /** `seconds` of speech then quiet, 100 ms apart. */
  const speak = (seconds: number) => {
    for (let i = 0; i < seconds * 10; i++) tick(100, 0.2);
  };
  const quiet = (seconds: number) => {
    for (let i = 0; i < seconds * 10; i++) tick(100, 0.002);
  };
  const settle = () => vi.advanceTimersByTimeAsync(0);
  return {
    controller,
    voice,
    recorder,
    sent,
    states,
    transcribe,
    tick,
    speak,
    quiet,
    settle,
    advance: (ms: number) => (clock += ms),
  };
}

describe('VoiceTurnController', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());

  it('reads the question aloud, listens, and sends the answer after two seconds of quiet', async () => {
    const t = setup();
    t.controller.sync([opening], true);
    await t.settle();
    expect(t.voice.said).toEqual(['Hi! Tell me about yourself.']);
    expect(t.controller.current.phase).toBe('listening');
    expect(t.controller.current.caption).toBe(opening.text);

    t.quiet(1.2); // the room, before the answer
    t.speak(4);
    expect(t.controller.current.heard).toBe(true);
    t.quiet(1.5);
    expect(t.controller.current.phase).toBe('listening'); // a pause, not the end
    t.quiet(0.6);
    await t.settle();
    await t.settle();

    expect(t.transcribe).toHaveBeenCalledWith(expect.any(Blob), 'audio/webm', opening.text);
    expect(t.sent).toHaveLength(1);
    const [answer] = t.sent;
    expect(answer!.text).toBe('Um, I build React apps at Acme, basically.');
    expect(answer!.delivery).toMatchObject({
      atMs: 0,
      pauseBeforeMs: 1_300,
      words: 8,
      fillers: { um: 1, basically: 1 },
      fillerCount: 2,
    });
    expect(answer!.delivery.speechMs).toBe(3_900);
    expect(answer!.delivery.wpm).toBe(123);
    expect(answer!.delivery.camera?.eyeContactPct).toBe(70);
    expect(t.controller.current.phase).toBe('thinking');
    expect(t.controller.current.answerText).toBe(answer!.text);
  });

  it('ends the answer on "Done answering" too', async () => {
    const t = setup();
    t.controller.sync([opening], true);
    await t.settle();
    t.speak(2);
    await t.controller.done();
    expect(t.sent).toHaveLength(1);
  });

  it('speaks the next question when the reply arrives, and not the same one twice', async () => {
    const t = setup();
    t.controller.sync([opening], true);
    await t.settle();
    t.speak(2);
    await t.controller.done();
    const reply: VoiceTurn = {
      id: 't2',
      speaker: 'INTERVIEWER',
      kind: 'FOLLOW_UP',
      text: 'Why React?',
    };
    const answer: VoiceTurn = { id: 't1', speaker: 'CANDIDATE', kind: 'ANSWER', text: 'x' };
    t.controller.sync([opening, answer], true); // the reply isn't in yet
    expect(t.controller.current.phase).toBe('thinking');
    t.controller.sync([opening, answer, reply], true);
    await t.settle();
    t.controller.sync([opening, answer, reply], true);
    await t.settle();
    expect(t.voice.said).toEqual(['Hi! Tell me about yourself.', 'Why React?']);
    expect(t.controller.current.phase).toBe('listening');
  });

  it('says the closing words and stops listening when the interview ends', async () => {
    const t = setup();
    const closing: VoiceTurn = {
      id: 't9',
      speaker: 'INTERVIEWER',
      kind: 'CLOSING',
      text: 'Thanks, goodbye.',
    };
    t.controller.sync([opening, closing], false);
    await t.settle();
    expect(t.voice.said).toEqual(['Thanks, goodbye.']);
    expect(t.controller.current.phase).toBe('over');
    expect(t.recorder.starts).toBe(0);
  });

  it("doesn't send silence: it asks to answer again", async () => {
    const t = setup();
    t.controller.sync([opening], true);
    await t.settle();
    t.quiet(3);
    await t.controller.done();
    expect(t.sent).toHaveLength(0);
    expect(t.controller.current).toMatchObject({
      phase: 'error',
      error: NOTHING_HEARD,
      retry: 'listen',
    });
    await t.controller.retry();
    expect(t.controller.current.phase).toBe('listening');
    expect(t.recorder.starts).toBe(2);
  });

  it("doesn't end by quiet while code is being written", async () => {
    const t = setup({
      autoEnd: () => false,
      code: () => ({ code: 'return 1', codeLanguage: 'python' }),
    });
    t.controller.sync([opening], true);
    await t.settle();
    t.speak(2);
    t.quiet(5);
    await t.settle();
    expect(t.controller.current.phase).toBe('listening');
    await t.controller.done();
    expect(t.sent[0]).toMatchObject({ code: 'return 1', codeLanguage: 'python' });
  });

  it('keeps the recording to try the transcription again, or takes it typed', async () => {
    const t = setup();
    t.transcribe.mockRejectedValueOnce(new Error('Speaking needs your OpenAI key.'));
    t.controller.sync([opening], true);
    await t.settle();
    t.speak(2);
    await t.controller.done();
    expect(t.controller.current).toMatchObject({
      phase: 'error',
      retry: 'transcribe',
      error: 'Speaking needs your OpenAI key.',
    });
    await t.controller.retry();
    expect(t.transcribe).toHaveBeenCalledTimes(2);
    expect(t.sent).toHaveLength(1);

    const typed = setup();
    typed.transcribe.mockRejectedValueOnce(new Error('offline'));
    typed.controller.sync([opening], true);
    await typed.settle();
    typed.speak(2);
    await typed.controller.done();
    await typed.controller.sendTyped('I build React apps.');
    expect(typed.sent[0]!.text).toBe('I build React apps.');
    expect(typed.sent[0]!.delivery.words).toBe(4);
  });

  it('retries a send that failed, but leaves a saved answer to the page', async () => {
    let fail: unknown = new Error('Cannot reach the server');
    const sent: AnswerToSend[] = [];
    const t = setup({
      send: async (a) => {
        if (fail) {
          const e = fail;
          fail = null;
          throw e;
        }
        sent.push(a);
      },
    });
    t.controller.sync([opening], true);
    await t.settle();
    t.speak(2);
    await t.controller.done();
    expect(t.controller.current).toMatchObject({ phase: 'error', retry: 'send' });
    await t.controller.retry();
    expect(sent).toHaveLength(1);

    fail = { status: 503 };
    const saved = setup({
      send: async () => {
        throw { status: 503 };
      },
    });
    saved.controller.sync([opening], true);
    await saved.settle();
    saved.speak(2);
    await saved.controller.done();
    expect(saved.controller.current.phase).toBe('thinking');
  });

  it('repeats the question, dropping an answer just started', async () => {
    const t = setup();
    t.controller.sync([opening], true);
    await t.settle();
    t.speak(1);
    await t.controller.repeat();
    expect(t.recorder.cancels).toBe(1);
    expect(t.voice.said).toHaveLength(2);
    expect(t.controller.current.phase).toBe('listening');
    expect(t.controller.current.heard).toBe(false);
  });

  it('waits for the voice to finish before listening', async () => {
    const t = setup();
    t.voice.instant = false;
    t.controller.sync([opening], true);
    await t.settle();
    expect(t.controller.current.phase).toBe('speaking');
    expect(t.recorder.starts).toBe(0);
    t.voice.finish();
    await t.settle();
    expect(t.controller.current.phase).toBe('listening');
  });

  it('says when the microphone is refused', async () => {
    const t = setup();
    t.recorder.refuse = new Error('Allow the microphone for Offerpath.');
    t.controller.sync([opening], true);
    await t.settle();
    expect(t.controller.current).toMatchObject({
      phase: 'error',
      retry: 'listen',
      error: 'Allow the microphone for Offerpath.',
    });
  });

  it('ends a very long answer by itself', async () => {
    const t = setup({ maxAnswerMs: 10_000 });
    t.controller.sync([opening], true);
    await t.settle();
    t.speak(3);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.sent).toHaveLength(1);
  });
});

describe('SilenceDetector', () => {
  it('ends after quiet that follows enough speech', () => {
    const d = new SilenceDetector({ silenceMs: 2_000, minSpeechMs: 600 });
    let t = 0;
    const feed = (level: number, n: number) => {
      let s = d.state;
      for (let i = 0; i < n; i++) s = d.feed(level, (t += 100));
      return s;
    };
    expect(feed(0.003, 10)).toBe('waiting');
    expect(feed(0.1, 3)).toBe('speaking'); // a cough: too short to end on
    expect(feed(0.003, 25)).toBe('pausing');
    expect(feed(0.1, 10)).toBe('speaking');
    expect(feed(0.003, 15)).toBe('pausing');
    expect(d.longestGapMs).toBe(2_500);
    expect(feed(0.003, 6)).toBe('ended');
    expect(d.firstSpeechAt).toBe(1_100);
    expect(d.voicedMs).toBe(1_100);
  });

  it('follows a noisy room', () => {
    const d = new SilenceDetector();
    let t = 0;
    for (let i = 0; i < 20; i++) d.feed(0.03, (t += 100));
    expect(d.isSpeech(0.04)).toBe(false);
    expect(d.isSpeech(0.2)).toBe(true);
    expect(d.heard).toBe(false);
  });
});

describe('spokenText', () => {
  it('leaves markdown and code out of what is read aloud', () => {
    expect(
      spokenText('## Next\n- Use **`useMemo`** here.\n```js\nx()\n```\nSee [docs](http://x).'),
    ).toBe('Next Use useMemo here. See docs.');
  });
});
