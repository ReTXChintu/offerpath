/*
 * Voice mock interviews (docs/mock-interview.md, "Voice mode"): the shapes the
 * device measures and the API stores. Numbers and short labels only; the
 * camera's picture and the microphone's audio never leave the device (the
 * answer's audio goes to the server's transcription once, and isn't kept).
 */

export type Posture = 'UPRIGHT' | 'SLOUCHING' | 'LEANING' | 'AWAY';
export type Framing = 'GOOD' | 'OFF_CENTRE' | 'TOO_CLOSE' | 'TOO_FAR' | 'NO_FACE';
export type Light = 'GOOD' | 'DARK' | 'BACKLIT';

/** One point of an answer's timeline, about one a second. */
export interface TimelinePoint {
  /** Seconds from the answer's start. */
  t: number;
  posture: Posture;
  eye: boolean;
  fidget: boolean;
}

/** What the camera measured during one answer. */
export interface CameraDelivery {
  samples: number;
  faceVisiblePct: number;
  eyeContactPct: number | null;
  uprightPct: number | null;
  smilePct: number | null;
  fidgetMoments: number;
  faceTouches: number;
  longestFlatMs: number | null;
  framing: Framing | null;
  light: Light | null;
  timeline: TimelinePoint[];
}

/** One answer's delivery, sent with the answer. */
export interface AnswerDelivery {
  /** When listening for this answer started, in ms from the start of the session. */
  atMs: number;
  durationMs: number;
  speechMs: number;
  pauseBeforeMs: number | null;
  longestPauseMs: number | null;
  words: number;
  wpm: number | null;
  fillers: Record<string, number>;
  fillerCount: number;
  camera: CameraDelivery | null;
}

/** The whole interview's delivery, written by the API with the report. */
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
    framing: Framing | null;
    light: Light | null;
  } | null;
  tips: string[];
}

/** A voice interview's choices, made on the setup screen. */
export interface MockOptions {
  feedbackAfterEach: boolean;
  nudges: boolean;
  naturalVoice: boolean;
  camera: boolean;
  recording: boolean;
  /** The Practice hub's "How long?": sets how many questions are asked. Null is the full interview. */
  minutes?: 5 | 15 | 30 | null;
}

export const DEFAULT_MOCK_OPTIONS: MockOptions = {
  feedbackAfterEach: false,
  nudges: false,
  naturalVoice: false,
  camera: true,
  recording: false,
  minutes: null,
};

/** What the camera saw at one moment (a few times a second). */
export interface FrameSample {
  /** ms on the session's clock. */
  t: number;
  face: boolean;
  /** Looking at the camera; null without a face. */
  eye: boolean | null;
  posture: Posture;
  /** Null without a face. */
  smile: boolean | null;
  /** Head and shoulder movement since the previous sample, in shoulder widths; null for the first. */
  motion: number | null;
  handNearFace: boolean;
  framing: Framing;
  /** Null when it wasn't measured this time. */
  light: Light | null;
}
