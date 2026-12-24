import {
  answerDeliverySchema,
  deliveryTips,
  describeDelivery,
  summarizeDelivery,
  type AnswerDelivery,
} from './delivery.js';

const camera = (over: Partial<NonNullable<AnswerDelivery['camera']>> = {}) => ({
  samples: 100,
  faceVisiblePct: 98,
  eyeContactPct: 80,
  uprightPct: 90,
  smilePct: 30,
  fidgetMoments: 0,
  faceTouches: 0,
  longestFlatMs: 20_000,
  framing: 'GOOD' as const,
  light: 'GOOD' as const,
  timeline: [{ t: 0, posture: 'UPRIGHT' as const, eye: true, fidget: false }],
  ...over,
});

const answer = (over: Partial<AnswerDelivery> = {}): AnswerDelivery => ({
  atMs: 0,
  durationMs: 62_000,
  speechMs: 60_000,
  pauseBeforeMs: 1_500,
  longestPauseMs: 1_200,
  words: 140,
  wpm: 140,
  fillers: { um: 2 },
  fillerCount: 2,
  camera: camera(),
  ...over,
});

describe('answerDeliverySchema', () => {
  it('takes numbers and labels', () => {
    expect(answerDeliverySchema.parse(answer())).toEqual(answer());
  });

  it('refuses anything else: an extra field, a picture, free text in a label', () => {
    expect(() =>
      answerDeliverySchema.parse({ ...answer(), frame: 'data:image/png;base64,AAA' }),
    ).toThrow();
    expect(() =>
      answerDeliverySchema.parse({ ...answer(), camera: { ...camera(), snapshot: 'AAA' } }),
    ).toThrow();
    expect(() =>
      answerDeliverySchema.parse({ ...answer(), camera: { ...camera(), framing: 'my face' } }),
    ).toThrow();
    expect(() =>
      answerDeliverySchema.parse({ ...answer(), fillers: { 'I said this whole sentence': 1 } }),
    ).toThrow();
  });
});

describe('summarizeDelivery', () => {
  it('is null without a spoken answer', () => {
    expect(summarizeDelivery([])).toBeNull();
    expect(summarizeDelivery([answer({ words: 0, speechMs: 0 })])).toBeNull();
  });

  it('adds up pace and fillers, and weights the camera by samples', () => {
    const summary = summarizeDelivery([
      answer({ fillers: { um: 2, like: 1 }, fillerCount: 3 }),
      answer({
        words: 100,
        speechMs: 30_000,
        pauseBeforeMs: 4_500,
        fillers: { um: 1 },
        fillerCount: 1,
        camera: camera({ samples: 300, eyeContactPct: 40, framing: 'TOO_CLOSE' }),
      }),
    ])!;
    expect(summary.answers).toBe(2);
    expect(summary.words).toBe(240);
    expect(summary.wpm).toBe(160); // 240 words in 1.5 minutes
    expect(summary.fillerCount).toBe(4);
    expect(summary.topFillers).toEqual([
      { word: 'um', count: 3 },
      { word: 'like', count: 1 },
    ]);
    expect(summary.avgPauseBeforeMs).toBe(3_000);
    expect(summary.longestPauseBeforeMs).toBe(4_500);
    expect(summary.camera?.eyeContactPct).toBe(50); // (80×100 + 40×300) / 400
    expect(summary.camera?.framing).toBe('TOO_CLOSE');
    expect(summary.tips).toHaveLength(3);
  });

  it('has no camera part when the camera was off', () => {
    expect(summarizeDelivery([answer({ camera: null })])!.camera).toBeNull();
  });
});

describe('deliveryTips', () => {
  const base = summarizeDelivery([answer()])!;

  it('puts the clearest problem first', () => {
    const tips = deliveryTips({
      ...base,
      camera: { ...base.camera!, eyeContactPct: 20 },
      wpm: 175,
    });
    expect(tips[0]).toContain('Look into the camera lens');
    expect(tips[0]).toContain('20%');
    expect(tips[1]).toContain('Slow down');
  });

  it('counts filler words, pauses and short answers', () => {
    const tips = deliveryTips({
      ...base,
      answers: 4,
      fillerCount: 12,
      fillersPerMinute: 6,
      topFillers: [{ word: 'basically', count: 7 }],
      avgPauseBeforeMs: 6_000,
      avgAnswerSec: 12,
      camera: null,
    });
    expect(tips.join(' ')).toContain('"basically"');
    expect(tips.join(' ')).toContain('Start answering sooner');
    expect(tips.join(' ')).toContain('Say more');
  });

  it('praises what went well, and always gives three', () => {
    const tips = deliveryTips(base);
    expect(tips).toHaveLength(3);
    expect(tips[0]).toContain('Good eye contact');
    expect(deliveryTips({ ...base, camera: null, wpm: null })).toHaveLength(3);
  });

  it('says how to fix the light and the framing', () => {
    const tips = deliveryTips({
      ...base,
      camera: { ...base.camera!, light: 'BACKLIT', framing: 'TOO_FAR' },
    });
    expect(tips.join(' ')).toContain('not behind you');
    expect(tips.join(' ')).toContain('closer to the camera');
  });
});

describe('describeDelivery', () => {
  it('writes overall and per-answer lines for the grader', () => {
    const text = describeDelivery(summarizeDelivery([answer()])!, [
      { turnOrder: 2, delivery: answer() },
    ]);
    expect(text).toContain('Overall (1 answers, 60 s of speech): 140 words/min, 2 filler words');
    expect(text).toContain('eye contact 80%');
    expect(text).toContain('- Answer after question [#2]: 60 s, 140 words/min');
  });
});
