import { z } from 'zod';

/*
 * Voice mock interviews: how the candidate came across (docs/mock-interview.md).
 *
 * The desktop or browser measures each answer on the device: pace, filler
 * words and pauses from the transcript and the microphone, and eye contact,
 * posture, fidgeting, smiling, framing and light from the camera. Only
 * numbers and short labels reach the server (the schema below is strict:
 * nothing else gets in), never video or audio. Here they are checked,
 * added up over the interview, written out for the report's grader, and
 * turned into three plain tips.
 */

export const POSTURES = ['UPRIGHT', 'SLOUCHING', 'LEANING', 'AWAY'] as const;
export const FRAMINGS = ['GOOD', 'OFF_CENTRE', 'TOO_CLOSE', 'TOO_FAR', 'NO_FACE'] as const;
export const LIGHTS = ['GOOD', 'DARK', 'BACKLIT'] as const;

const pct = z.number().min(0).max(100);
const ms = z
  .number()
  .int()
  .min(0)
  .max(4 * 3_600_000);

const cameraSchema = z
  .object({
    /** Camera samples taken during this answer (a few a second). */
    samples: z.number().int().min(0).max(100_000),
    faceVisiblePct: pct,
    eyeContactPct: pct.nullable(),
    uprightPct: pct.nullable(),
    smilePct: pct.nullable(),
    /** Stretches of a second or more of restless head and shoulder movement. */
    fidgetMoments: z.number().int().min(0).max(10_000),
    /** A hand near the face. */
    faceTouches: z.number().int().min(0).max(10_000),
    /** The longest stretch without a smile. */
    longestFlatMs: ms.nullable(),
    /** The most common framing and light while answering. */
    framing: z.enum(FRAMINGS).nullable(),
    light: z.enum(LIGHTS).nullable(),
    /** About one point a second, `t` in seconds from the answer's start. */
    timeline: z
      .array(
        z
          .object({
            t: z.number().min(0).max(3_600),
            posture: z.enum(POSTURES),
            eye: z.boolean(),
            fidget: z.boolean(),
          })
          .strict(),
      )
      .max(900),
  })
  .strict();

/** One answer's delivery, as the client sends it with the answer. */
export const answerDeliverySchema = z
  .object({
    /** When listening for this answer started, in ms from the start of the interview page's session. */
    atMs: ms,
    /** From listening start to the end of the answer. */
    durationMs: ms,
    /** From the first speech to the last. */
    speechMs: ms,
    /** From listening start to the first speech; null when nothing was heard. */
    pauseBeforeMs: ms.nullable(),
    /** The longest silence inside the answer. */
    longestPauseMs: ms.nullable(),
    words: z.number().int().min(0).max(20_000),
    wpm: z.number().min(0).max(500).nullable(),
    /** Filler word → how often. */
    fillers: z
      .record(z.string().regex(/^[a-z' ]{1,20}$/), z.number().int().min(0).max(5_000))
      .refine((f) => Object.keys(f).length <= 20, 'Too many filler words.'),
    fillerCount: z.number().int().min(0).max(20_000),
    /** Null when the camera was off. */
    camera: cameraSchema.nullable(),
  })
  .strict();

export type AnswerDelivery = z.infer<typeof answerDeliverySchema>;

/** A voice interview's choices, made on the setup screen. */
export const mockOptionsSchema = z
  .object({
    /** Show the language corrections and the interviewer's judgement after each answer. */
    feedbackAfterEach: z.boolean().default(false),
    /** Small, quiet hints during the interview ("Look at the camera"), at most one every 30 s. */
    nudges: z.boolean().default(false),
    /** The interviewer speaks with OpenAI's voice (the user's key) instead of the system's. */
    naturalVoice: z.boolean().default(false),
    /** The camera's body-language coaching, on the device. */
    camera: z.boolean().default(true),
    /** A recording kept on this computer only. */
    recording: z.boolean().default(false),
    /**
     * The Practice hub's "How long?": 5, 15 or 30 minutes sets how many
     * questions the interviewer asks (`mock-pacing.ts`). Null is the full interview.
     */
    minutes: z
      .union([z.literal(5), z.literal(15), z.literal(30)])
      .nullable()
      .default(null),
  })
  .strict();

export type MockOptions = z.infer<typeof mockOptionsSchema>;
export type CameraDelivery = z.infer<typeof cameraSchema>;

/** The whole interview's delivery: what the report's "How you came across" shows. */
export interface DeliverySummary {
  answers: number;
  speechSec: number;
  words: number;
  wpm: number | null;
  fillerCount: number;
  fillersPerMinute: number | null;
  topFillers: { word: string; count: number }[];
  avgPauseBeforeMs: number | null;
  longestPauseBeforeMs: number | null;
  avgAnswerSec: number | null;
  camera: {
    samples: number;
    faceVisiblePct: number;
    eyeContactPct: number | null;
    uprightPct: number | null;
    smilePct: number | null;
    fidgetMoments: number;
    faceTouches: number;
    longestFlatMs: number | null;
    framing: (typeof FRAMINGS)[number] | null;
    light: (typeof LIGHTS)[number] | null;
  } | null;
  /** Three plain, concrete tips, the most useful first. */
  tips: string[];
}

const round = (n: number) => Math.round(n);

/** A sample-weighted average of a percentage the camera measured, or null. */
function weighted(cams: CameraDelivery[], pick: (c: CameraDelivery) => number | null) {
  let sum = 0;
  let weight = 0;
  for (const c of cams) {
    const v = pick(c);
    if (v === null || c.samples === 0) continue;
    sum += v * c.samples;
    weight += c.samples;
  }
  return weight > 0 ? round(sum / weight) : null;
}

/** The most common label, weighted by samples; issues win a tie with GOOD. */
function mostCommon<T extends string>(
  cams: CameraDelivery[],
  pick: (c: CameraDelivery) => T | null,
) {
  const counts = new Map<T, number>();
  for (const c of cams) {
    const v = pick(c);
    if (v) counts.set(v, (counts.get(v) ?? 0) + Math.max(1, c.samples));
  }
  let best: T | null = null;
  let bestCount = -1;
  for (const [label, count] of counts) {
    if (count > bestCount || (count === bestCount && label !== 'GOOD')) {
      best = label;
      bestCount = count;
    }
  }
  return best;
}

/** Adds up every answer's delivery; null when no answer has any. */
export function summarizeDelivery(deliveries: readonly AnswerDelivery[]): DeliverySummary | null {
  const answers = deliveries.filter((d) => d.words > 0 || d.speechMs > 0);
  if (answers.length === 0) return null;

  const speechMs = answers.reduce((s, d) => s + d.speechMs, 0);
  const words = answers.reduce((s, d) => s + d.words, 0);
  const fillerCount = answers.reduce((s, d) => s + d.fillerCount, 0);
  const minutes = speechMs / 60_000;
  const fillers = new Map<string, number>();
  for (const d of answers) {
    for (const [word, count] of Object.entries(d.fillers)) {
      fillers.set(word, (fillers.get(word) ?? 0) + count);
    }
  }
  const pauses = answers.map((d) => d.pauseBeforeMs).filter((p): p is number => p !== null);
  const cams = answers.map((d) => d.camera).filter((c): c is CameraDelivery => c !== null);

  const summary: DeliverySummary = {
    answers: answers.length,
    speechSec: round(speechMs / 1000),
    words,
    // Under ten seconds of speech says nothing about pace.
    wpm: speechMs >= 10_000 ? round(words / minutes) : null,
    fillerCount,
    fillersPerMinute: speechMs >= 10_000 ? Math.round((fillerCount / minutes) * 10) / 10 : null,
    topFillers: [...fillers.entries()]
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 3)
      .map(([word, count]) => ({ word, count })),
    avgPauseBeforeMs:
      pauses.length > 0 ? round(pauses.reduce((s, p) => s + p, 0) / pauses.length) : null,
    longestPauseBeforeMs: pauses.length > 0 ? Math.max(...pauses) : null,
    avgAnswerSec: round(speechMs / answers.length / 1000),
    camera:
      cams.length === 0
        ? null
        : {
            samples: cams.reduce((s, c) => s + c.samples, 0),
            faceVisiblePct: weighted(cams, (c) => c.faceVisiblePct) ?? 0,
            eyeContactPct: weighted(cams, (c) => c.eyeContactPct),
            uprightPct: weighted(cams, (c) => c.uprightPct),
            smilePct: weighted(cams, (c) => c.smilePct),
            fidgetMoments: cams.reduce((s, c) => s + c.fidgetMoments, 0),
            faceTouches: cams.reduce((s, c) => s + c.faceTouches, 0),
            longestFlatMs: cams.reduce<number | null>(
              (m, c) =>
                c.longestFlatMs === null
                  ? m
                  : m === null
                    ? c.longestFlatMs
                    : Math.max(m, c.longestFlatMs),
              null,
            ),
            framing: mostCommon(cams, (c) => c.framing),
            light: mostCommon(cams, (c) => c.light),
          },
    tips: [],
  };
  summary.tips = deliveryTips(summary);
  return summary;
}

interface Tip {
  /** Higher = more worth saying. */
  weight: number;
  text: string;
}

/**
 * Three tips in plain words, the most useful first: the clearest problems,
 * then what went well, then a general one so there are always three.
 */
export function deliveryTips(s: Omit<DeliverySummary, 'tips'>): string[] {
  const issues: Tip[] = [];
  const praise: Tip[] = [];
  const cam = s.camera;
  const minutes = s.speechSec / 60;

  if (cam && cam.eyeContactPct !== null) {
    if (cam.eyeContactPct < 55) {
      issues.push({
        weight: 60 - cam.eyeContactPct,
        text: `Look into the camera lens, not at your own picture or the screen, for most of each answer. Your eye contact was ${cam.eyeContactPct}% of the time.`,
      });
    } else if (cam.eyeContactPct >= 70) {
      praise.push({
        weight: cam.eyeContactPct - 60,
        text: `Good eye contact (${cam.eyeContactPct}% of the time): keep looking into the lens like that.`,
      });
    }
  }
  if (cam && cam.uprightPct !== null) {
    if (cam.uprightPct < 65) {
      issues.push({
        weight: (70 - cam.uprightPct) * 0.8,
        text: `Sit up with your back against the chair and your shoulders level. You slouched or leaned for ${100 - cam.uprightPct}% of your answers.`,
      });
    } else if (cam.uprightPct >= 85) {
      praise.push({
        weight: 15,
        text: 'You sat upright and steady: that looks confident on camera.',
      });
    }
  }
  if (s.wpm !== null) {
    if (s.wpm > 170) {
      issues.push({
        weight: (s.wpm - 160) * 0.6,
        text: `Slow down a little: you spoke at ${s.wpm} words a minute. About 130 to 160 is easy to follow; pause after each main point.`,
      });
    } else if (s.wpm < 105) {
      issues.push({
        weight: (110 - s.wpm) * 0.5,
        text: `Keep a steadier pace: ${s.wpm} words a minute is slow. Know your first sentence for common questions so you start strong.`,
      });
    } else {
      praise.push({ weight: 10, text: `Your pace was easy to follow (${s.wpm} words a minute).` });
    }
  }
  if (s.fillersPerMinute !== null && s.fillersPerMinute > 3 && s.fillerCount >= 4) {
    const top = s.topFillers[0]?.word;
    issues.push({
      weight: s.fillersPerMinute * 5,
      text: `Swap filler words for a short silent pause: you said ${s.fillerCount}${top ? `, most often "${top}"` : ''}. A pause sounds more sure than "um".`,
    });
  }
  if (s.avgPauseBeforeMs !== null && s.avgPauseBeforeMs > 4_000) {
    issues.push({
      weight: s.avgPauseBeforeMs / 300,
      text: `Start answering sooner: you waited about ${Math.round(s.avgPauseBeforeMs / 1000)} s before speaking. Say "Let me think for a second" so the silence has a reason.`,
    });
  }
  if (s.avgAnswerSec !== null && s.answers >= 2) {
    if (s.avgAnswerSec < 20) {
      issues.push({
        weight: (25 - s.avgAnswerSec) * 1.2,
        text: `Say more: your answers averaged ${s.avgAnswerSec} s. For project and behavioural questions aim for one to two minutes with a real example: the situation, what you did, and the result.`,
      });
    } else if (s.avgAnswerSec > 180) {
      issues.push({
        weight: (s.avgAnswerSec - 150) / 4,
        text: `Keep answers tighter: they averaged ${Math.round(s.avgAnswerSec / 60)} minutes. Give the main point first, then stop and let the interviewer ask for more.`,
      });
    }
  }
  if (cam && cam.smilePct !== null && (cam.smilePct < 10 || (cam.longestFlatMs ?? 0) > 180_000)) {
    issues.push({
      weight: 12,
      text: 'Let a smile in now and then, especially when you greet the interviewer and when you talk about work you enjoyed.',
    });
  } else if (cam && cam.smilePct !== null && cam.smilePct >= 25) {
    praise.push({
      weight: 8,
      text: 'You smiled naturally, which comes across as warm and engaged.',
    });
  }
  if (cam && minutes > 0 && (cam.fidgetMoments / minutes > 1.5 || cam.faceTouches >= 3)) {
    issues.push({
      weight: 14 + cam.faceTouches,
      text: 'Keep your hands still and away from your face: rest them on the desk and use them for an occasional gesture.',
    });
  }
  if (cam?.framing && cam.framing !== 'GOOD') {
    issues.push({
      weight: 18,
      text:
        cam.framing === 'TOO_CLOSE'
          ? 'Sit a little further from the camera, so your head and shoulders fit in the picture.'
          : cam.framing === 'TOO_FAR'
            ? 'Move a little closer to the camera, so your face fills more of the picture.'
            : cam.framing === 'NO_FACE'
              ? 'Stay in the picture: the camera often could not see your face.'
              : 'Centre yourself in the picture, with your eyes about a third of the way down.',
    });
  }
  if (cam?.light && cam.light !== 'GOOD') {
    issues.push({
      weight: 16,
      text:
        cam.light === 'BACKLIT'
          ? 'Put the light in front of you, not behind you: a bright window behind you hides your face.'
          : 'Add light in front of you (a lamp or a window): your face was hard to see.',
    });
  }

  const tips = [
    ...issues.sort((a, b) => b.weight - a.weight),
    ...praise.sort((a, b) => b.weight - a.weight),
  ].map((t) => t.text);
  const general = [
    'Practise out loud once more this week: a second voice interview shows what changed.',
    'Before the real interview, prepare a one-minute introduction and two project stories you can tell with a clear result.',
    'Keep water nearby and take a breath before each answer: it slows you down and calms the voice.',
  ];
  for (const g of general) if (tips.length < 3) tips.push(g);
  return tips.slice(0, 3);
}

/** Writes the measures out for the report's grader: overall, then per answer. */
export function describeDelivery(
  summary: DeliverySummary,
  perAnswer: readonly { turnOrder: number; delivery: AnswerDelivery }[],
): string {
  const line = (d: {
    wpm: number | null;
    fillerCount: number;
    pauseBeforeMs?: number | null;
    camera: {
      eyeContactPct: number | null;
      uprightPct: number | null;
      smilePct: number | null;
    } | null;
  }) =>
    [
      d.wpm !== null ? `${d.wpm} words/min` : null,
      `${d.fillerCount} filler words`,
      d.pauseBeforeMs !== undefined && d.pauseBeforeMs !== null
        ? `${(d.pauseBeforeMs / 1000).toFixed(1)} s before answering`
        : null,
      d.camera && d.camera.eyeContactPct !== null ? `eye contact ${d.camera.eyeContactPct}%` : null,
      d.camera && d.camera.uprightPct !== null ? `upright ${d.camera.uprightPct}%` : null,
      d.camera && d.camera.smilePct !== null ? `smiling ${d.camera.smilePct}%` : null,
    ]
      .filter(Boolean)
      .join(', ');
  const overall = `Overall (${summary.answers} answers, ${summary.speechSec} s of speech): ${line({
    ...summary,
    pauseBeforeMs: summary.avgPauseBeforeMs,
  })}${summary.topFillers.length ? `; most used fillers: ${summary.topFillers.map((f) => `"${f.word}" ×${f.count}`).join(', ')}` : ''}${summary.camera ? `; ${summary.camera.fidgetMoments} restless moments, ${summary.camera.faceTouches} face touches` : '; camera off'}.`;
  const answers = perAnswer.map(
    ({ turnOrder, delivery }) =>
      `- Answer after question [#${turnOrder}]: ${Math.round(delivery.speechMs / 1000)} s, ${line(delivery)}.`,
  );
  return [overall, ...answers].join('\n');
}
