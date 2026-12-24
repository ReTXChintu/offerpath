import type { CameraDelivery, FrameSample, Framing, Light, Posture, TimelinePoint } from './types';

/*
 * Body language from the camera, as pure geometry over what MediaPipe's Face
 * Landmarker and Pose Landmarker return for a frame (normalised image
 * coordinates: x and y from 0 to 1, top left at 0,0). Nothing here sees a
 * picture: only landmark points, a 4x4 head transform, blendshape scores
 * and a tiny grid of brightness values. docs/mock-interview.md says how
 * each measure is worked out; the thresholds are first guesses to check
 * with real interviews.
 */

export interface Point {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

/** What a face frame gives: 478 points, the head's transform, blendshape scores. */
export interface FaceFrame {
  landmarks: readonly Point[];
  /** 16 numbers, 4x4 (MediaPipe's facial transformation matrix). */
  matrix?: readonly number[] | null;
  /** Blendshape name → score 0-1 (mouthSmileLeft, ...). */
  blendshapes?: Readonly<Record<string, number>> | null;
}

/** What a pose frame gives: 33 points with a visibility each. */
export interface PoseFrame {
  landmarks: readonly Point[];
}

// Face Landmarker indices.
const NOSE_TIP = 1;
const RIGHT_EYE_OUTER = 33;
const RIGHT_EYE_INNER = 133;
const LEFT_EYE_INNER = 362;
const LEFT_EYE_OUTER = 263;
const RIGHT_EYE_TOP = 159;
const RIGHT_EYE_BOTTOM = 145;
const LEFT_EYE_TOP = 386;
const LEFT_EYE_BOTTOM = 374;
const RIGHT_IRIS = 468;
const LEFT_IRIS = 473;

// Pose Landmarker indices.
const P_NOSE = 0;
const P_LEFT_EAR = 7;
const P_RIGHT_EAR = 8;
const P_LEFT_SHOULDER = 11;
const P_RIGHT_SHOULDER = 12;
const P_HANDS = [15, 16, 19, 20]; // wrists and index fingers

const deg = (r: number) => (r * 180) / Math.PI;
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const visible = (p: Point | undefined, min = 0.5): p is Point =>
  !!p && (p.visibility === undefined || p.visibility >= min);

/**
 * Head yaw and pitch in degrees from the face's 4x4 transform (column
 * major, as MediaPipe gives it). Only their size against the calibration
 * matters, so a transposed matrix (which flips the signs) gives the same
 * verdicts.
 */
export function headPoseFromMatrix(m: readonly number[]): { yaw: number; pitch: number } {
  const r20 = m[2] ?? 0;
  const r21 = m[6] ?? 0;
  const r22 = m[10] ?? 1;
  return {
    yaw: deg(Math.atan2(-r20, Math.hypot(r21, r22))),
    pitch: deg(Math.atan2(r21, r22)),
  };
}

/** A rougher yaw and pitch from the points alone, when there's no matrix. */
export function headPoseFromLandmarks(lm: readonly Point[]): { yaw: number; pitch: number } | null {
  const nose = lm[NOSE_TIP];
  const r = lm[RIGHT_EYE_OUTER];
  const l = lm[LEFT_EYE_OUTER];
  if (!nose || !r || !l) return null;
  const eyes = mid(r, l);
  const width = dist(r, l);
  if (width === 0) return null;
  return {
    // About 0.3 eye widths of nose offset is 30 degrees.
    yaw: ((nose.x - eyes.x) / width) * 100,
    // The nose sits about 0.6 eye widths under the eyes looking straight on.
    pitch: ((nose.y - eyes.y) / width - 0.6) * 100,
  };
}

/**
 * Where the irises sit between the eye corners and lids: 0,0 is the middle;
 * x and y run from about -0.5 to 0.5. Null without iris points.
 */
export function irisOffset(lm: readonly Point[]): { x: number; y: number } | null {
  const one = (iris: number, a: number, b: number, top: number, bottom: number) => {
    const i = lm[iris];
    const pa = lm[a];
    const pb = lm[b];
    const pt = lm[top];
    const pbm = lm[bottom];
    if (!i || !pa || !pb || !pt || !pbm) return null;
    const left = Math.min(pa.x, pb.x);
    const w = Math.abs(pb.x - pa.x);
    const h = pbm.y - pt.y;
    if (w === 0 || h <= 0) return null;
    return { x: (i.x - left) / w - 0.5, y: (i.y - pt.y) / h - 0.5 };
  };
  const right = one(RIGHT_IRIS, RIGHT_EYE_OUTER, RIGHT_EYE_INNER, RIGHT_EYE_TOP, RIGHT_EYE_BOTTOM);
  const left = one(LEFT_IRIS, LEFT_EYE_INNER, LEFT_EYE_OUTER, LEFT_EYE_TOP, LEFT_EYE_BOTTOM);
  if (!right || !left) return right ?? left;
  return { x: (right.x + left.x) / 2, y: (right.y + left.y) / 2 };
}

/** Where the person sits when they sit well (the start's calibration). */
export interface Calibration {
  yaw: number;
  pitch: number;
  iris: { x: number; y: number } | null;
  /** Shoulders to ears, in shoulder widths. */
  headHeight: number | null;
  /** Shoulder slope, in shoulder widths. */
  tilt: number | null;
  /** The nose's sideways offset from between the shoulders, in shoulder widths. */
  offset: number | null;
  /** Shoulder width in the picture: bigger = closer. */
  size: number | null;
}

/** When no calibration was taken: straight at the camera, typical posture. */
export const DEFAULT_CALIBRATION: Calibration = {
  yaw: 0,
  pitch: 0,
  iris: null,
  headHeight: 0.55,
  tilt: 0,
  offset: 0,
  size: null,
};

/** The bands that count as "looking at the camera" and "sitting well". */
export const THRESHOLDS = {
  /** Degrees of head turn from the calibration. */
  yaw: 14,
  pitch: 14,
  /** Iris offset from the calibration. */
  iris: 0.16,
  /** Below this share of the calibrated head height: slouching. */
  slouch: 0.8,
  /** Shoulder slope change: leaning sideways. */
  tilt: 0.12,
  /** Head moved sideways off the shoulders. */
  offset: 0.25,
  /** Shoulder width changed this much: leaning in or back. */
  sizeMin: 0.8,
  sizeMax: 1.3,
  /** Movement per sample, in shoulder widths, that counts as restless. */
  motion: 0.06,
  /** A hand this close to the nose, in shoulder widths. */
  handNearFace: 0.55,
  /** Mean smile blendshape that counts as a smile. */
  smile: 0.4,
} as const;

/** Whether the person is looking at the camera, against the calibration. */
export function lookingAtCamera(face: FaceFrame, cal: Calibration = DEFAULT_CALIBRATION): boolean {
  const pose =
    face.matrix?.length === 16
      ? headPoseFromMatrix(face.matrix)
      : headPoseFromLandmarks(face.landmarks);
  if (!pose) return false;
  if (Math.abs(pose.yaw - cal.yaw) > THRESHOLDS.yaw) return false;
  if (Math.abs(pose.pitch - cal.pitch) > THRESHOLDS.pitch) return false;
  const iris = irisOffset(face.landmarks);
  if (iris) {
    const base = cal.iris ?? { x: 0, y: 0 };
    if (
      Math.abs(iris.x - base.x) > THRESHOLDS.iris ||
      Math.abs(iris.y - base.y) > THRESHOLDS.iris * 1.5
    ) {
      return false;
    }
  }
  return true;
}

/** Shoulder-and-head geometry, or null when the shoulders aren't seen. */
export function postureGeometry(
  pose: PoseFrame,
): { headHeight: number | null; tilt: number; offset: number | null; size: number } | null {
  const lm = pose.landmarks;
  const ls = lm[P_LEFT_SHOULDER];
  const rs = lm[P_RIGHT_SHOULDER];
  if (!visible(ls) || !visible(rs)) return null;
  const width = dist(ls, rs);
  if (width < 0.02) return null;
  const shoulders = mid(ls, rs);
  const le = lm[P_LEFT_EAR];
  const re = lm[P_RIGHT_EAR];
  const ears =
    visible(le, 0.3) && visible(re, 0.3)
      ? mid(le, re)
      : visible(le, 0.3)
        ? le
        : visible(re, 0.3)
          ? re
          : null;
  const nose = lm[P_NOSE];
  return {
    headHeight: ears ? (shoulders.y - ears.y) / width : null,
    tilt: (ls.y - rs.y) / width,
    offset: visible(nose, 0.3) ? (nose.x - shoulders.x) / width : null,
    size: width,
  };
}

/** Upright, slouching, leaning, or away (no shoulders in the picture). */
export function classifyPosture(
  pose: PoseFrame | null,
  cal: Calibration = DEFAULT_CALIBRATION,
): Posture {
  const g = pose ? postureGeometry(pose) : null;
  if (!g) return 'AWAY';
  if (
    g.headHeight !== null &&
    cal.headHeight !== null &&
    g.headHeight < cal.headHeight * THRESHOLDS.slouch
  ) {
    return 'SLOUCHING';
  }
  if (cal.tilt !== null && Math.abs(g.tilt - cal.tilt) > THRESHOLDS.tilt) return 'LEANING';
  if (
    g.offset !== null &&
    cal.offset !== null &&
    Math.abs(g.offset - cal.offset) > THRESHOLDS.offset
  ) {
    return 'LEANING';
  }
  if (cal.size !== null) {
    const ratio = g.size / cal.size;
    if (ratio < THRESHOLDS.sizeMin || ratio > THRESHOLDS.sizeMax) return 'LEANING';
  }
  return 'UPRIGHT';
}

/** The calibration from a few seconds of sitting well and looking at the camera. */
export function calibrate(
  frames: readonly { face: FaceFrame | null; pose: PoseFrame | null }[],
): Calibration {
  const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
  const heads = frames
    .map((f) =>
      f.face
        ? f.face.matrix?.length === 16
          ? headPoseFromMatrix(f.face.matrix)
          : headPoseFromLandmarks(f.face.landmarks)
        : null,
    )
    .filter((p): p is { yaw: number; pitch: number } => p !== null);
  const irises = frames
    .map((f) => (f.face ? irisOffset(f.face.landmarks) : null))
    .filter((p): p is { x: number; y: number } => p !== null);
  const geos = frames
    .map((f) => (f.pose ? postureGeometry(f.pose) : null))
    .filter((g): g is NonNullable<ReturnType<typeof postureGeometry>> => g !== null);
  const headHeights = geos.map((g) => g.headHeight).filter((h): h is number => h !== null);
  const offsets = geos.map((g) => g.offset).filter((o): o is number => o !== null);
  return {
    yaw: avg(heads.map((h) => h.yaw)) ?? 0,
    pitch: avg(heads.map((h) => h.pitch)) ?? 0,
    iris: irises.length
      ? { x: avg(irises.map((i) => i.x))!, y: avg(irises.map((i) => i.y))! }
      : null,
    headHeight: avg(headHeights) ?? DEFAULT_CALIBRATION.headHeight,
    tilt: avg(geos.map((g) => g.tilt)) ?? 0,
    offset: avg(offsets) ?? 0,
    size: avg(geos.map((g) => g.size)),
  };
}

/** Whether a smile shows, from the mouth's smile blendshapes. */
export function smiling(face: FaceFrame): boolean | null {
  const b = face.blendshapes;
  if (!b) return null;
  const left = b.mouthSmileLeft;
  const right = b.mouthSmileRight;
  if (left === undefined && right === undefined) return null;
  return ((left ?? 0) + (right ?? 0)) / 2 >= THRESHOLDS.smile;
}

/** A hand (wrist or index finger) near the face. */
export function handNearFace(pose: PoseFrame | null): boolean {
  if (!pose) return false;
  const lm = pose.landmarks;
  const nose = lm[P_NOSE];
  const ls = lm[P_LEFT_SHOULDER];
  const rs = lm[P_RIGHT_SHOULDER];
  if (!visible(nose) || !visible(ls) || !visible(rs)) return false;
  const width = dist(ls, rs);
  return P_HANDS.some((i) => {
    const h = lm[i];
    return visible(h, 0.6) && dist(h, nose) < width * THRESHOLDS.handNearFace;
  });
}

/** The face's box in the picture. */
export function faceBox(face: FaceFrame): { x: number; y: number; w: number; h: number } | null {
  if (face.landmarks.length === 0) return null;
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const p of face.landmarks) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/** Whether the face is centred and at a good distance. */
export function framingOf(face: FaceFrame | null): Framing {
  const box = face ? faceBox(face) : null;
  if (!box) return 'NO_FACE';
  if (box.w > 0.5) return 'TOO_CLOSE';
  if (box.w < 0.13) return 'TOO_FAR';
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  if (Math.abs(cx - 0.5) > 0.2 || cy < 0.2 || cy > 0.7) return 'OFF_CENTRE';
  return 'GOOD';
}

/**
 * Too dark or backlit, from a small grid of brightness values (0-255, row
 * by row) and the face's box: the whole frame dark, or the face much darker
 * than a bright background.
 */
export function lightOf(
  luma: ArrayLike<number>,
  width: number,
  height: number,
  box: { x: number; y: number; w: number; h: number } | null,
): Light {
  let all = 0;
  let inFace = 0;
  let faceCount = 0;
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const v = luma[row * width + col] ?? 0;
      all += v;
      const x = (col + 0.5) / width;
      const y = (row + 0.5) / height;
      if (box && x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
        inFace += v;
        faceCount++;
      }
    }
  }
  const n = width * height;
  if (n === 0) return 'GOOD';
  const mean = all / n;
  if (mean < 50) return 'DARK';
  if (box && faceCount > 0 && faceCount < n) {
    const face = inFace / faceCount;
    const rest = (all - inFace) / (n - faceCount);
    if (face < 70 && rest - face > 45) return 'BACKLIT';
  }
  return 'GOOD';
}

/** How much the head and shoulders moved between two frames, in shoulder widths. */
export function motionBetween(prev: PoseFrame | null, next: PoseFrame | null): number | null {
  if (!prev || !next) return null;
  const a = prev.landmarks;
  const b = next.landmarks;
  const width = (() => {
    const ls = b[P_LEFT_SHOULDER];
    const rs = b[P_RIGHT_SHOULDER];
    return visible(ls) && visible(rs) ? dist(ls, rs) : null;
  })();
  if (!width) return null;
  let moved = 0;
  let parts = 0;
  for (const i of [P_NOSE, P_LEFT_SHOULDER, P_RIGHT_SHOULDER]) {
    const p = a[i];
    const q = b[i];
    if (visible(p) && visible(q)) {
      moved += dist(p, q);
      parts++;
    }
  }
  return parts ? moved / parts / width : null;
}

/** One frame's sample: everything above at once. */
export function sampleFrame(input: {
  t: number;
  face: FaceFrame | null;
  pose: PoseFrame | null;
  previousPose: PoseFrame | null;
  calibration: Calibration;
  light?: Light | null;
}): FrameSample {
  const face = input.face && input.face.landmarks.length > 0 ? input.face : null;
  return {
    t: input.t,
    face: face !== null,
    eye: face ? lookingAtCamera(face, input.calibration) : null,
    posture: classifyPosture(input.pose, input.calibration),
    smile: face ? smiling(face) : null,
    motion: motionBetween(input.previousPose, input.pose),
    handNearFace: handNearFace(input.pose),
    framing: framingOf(face),
    light: input.light ?? null,
  };
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);

/** The most common label, issues first on a tie. */
function mostCommon<T extends string>(labels: readonly (T | null)[]): T | null {
  const counts = new Map<T, number>();
  for (const l of labels) if (l) counts.set(l, (counts.get(l) ?? 0) + 1);
  let best: T | null = null;
  let bestCount = 0;
  for (const [label, count] of counts) {
    if (count > bestCount || (count === bestCount && label !== 'GOOD')) {
      best = label;
      bestCount = count;
    }
  }
  return best;
}

/** Runs of `true` lasting at least `minMs`, with gaps under `gapMs` joined. */
function countRuns(
  samples: readonly FrameSample[],
  on: (s: FrameSample) => boolean,
  minMs: number,
  gapMs: number,
): number {
  let runs = 0;
  let start: number | null = null;
  let last: number | null = null;
  const close = () => {
    if (start !== null && last !== null && last - start >= minMs) runs++;
    start = null;
    last = null;
  };
  for (const s of samples) {
    if (on(s)) {
      if (start === null || (last !== null && s.t - last > gapMs)) {
        close();
        start = s.t;
      }
      last = s.t;
    }
  }
  close();
  return runs;
}

/**
 * One answer's camera measures from its samples (between `fromMs` and
 * `toMs` on the session's clock); null without samples.
 */
export function summarizeCamera(
  all: readonly FrameSample[],
  fromMs: number,
  toMs: number,
): CameraDelivery | null {
  const samples = all.filter((s) => s.t >= fromMs && s.t <= toMs);
  if (samples.length === 0) return null;
  const faces = samples.filter((s) => s.face);
  const posed = samples.filter((s) => s.posture !== 'AWAY');
  const smiles = faces.filter((s) => s.smile !== null);

  // The longest stretch with a face and no smile.
  let longestFlat: number | null = smiles.length ? 0 : null;
  let flatStart: number | null = null;
  for (const s of samples) {
    if (s.face && s.smile === false) {
      flatStart ??= s.t;
      longestFlat = Math.max(longestFlat ?? 0, s.t - flatStart);
    } else if (s.smile === true || !s.face) {
      flatStart = null;
    }
  }

  // One point a second: the most common posture, eye contact by majority, any restlessness.
  const timeline: TimelinePoint[] = [];
  const seconds = new Map<number, FrameSample[]>();
  for (const s of samples) {
    const sec = Math.floor((s.t - fromMs) / 1000);
    const list = seconds.get(sec) ?? [];
    list.push(s);
    seconds.set(sec, list);
  }
  for (const [sec, list] of [...seconds.entries()].sort((a, b) => a[0] - b[0]).slice(0, 900)) {
    const eyes = list.filter((s) => s.eye === true).length;
    timeline.push({
      t: sec,
      posture: mostCommon(list.map((s) => s.posture)) ?? 'AWAY',
      eye: eyes * 2 > list.length,
      fidget: list.some((s) => (s.motion ?? 0) > THRESHOLDS.motion),
    });
  }

  return {
    samples: samples.length,
    faceVisiblePct: pct(faces.length, samples.length) ?? 0,
    eyeContactPct: pct(faces.filter((s) => s.eye === true).length, faces.length),
    uprightPct: pct(posed.filter((s) => s.posture === 'UPRIGHT').length, posed.length),
    smilePct: pct(smiles.filter((s) => s.smile === true).length, smiles.length),
    fidgetMoments: countRuns(samples, (s) => (s.motion ?? 0) > THRESHOLDS.motion, 1_000, 1_000),
    faceTouches: countRuns(samples, (s) => s.handNearFace, 400, 1_000),
    longestFlatMs: longestFlat === null ? null : Math.round(longestFlat),
    framing: mostCommon(samples.map((s) => s.framing)),
    light: mostCommon(samples.map((s) => s.light)),
    timeline,
  };
}

/** At most one live hint in this long. */
export const NUDGE_EVERY_MS = 30_000;
/** The hints look at this much of the latest samples. */
export const NUDGE_WINDOW_MS = 6_000;

/**
 * A small, quiet hint for right now, or null: when the last few seconds
 * show a clear problem and no hint was given in the last 30 s.
 */
export function nudge(
  samples: readonly FrameSample[],
  now: number,
  lastNudgeAt: number | null,
): string | null {
  if (lastNudgeAt !== null && now - lastNudgeAt < NUDGE_EVERY_MS) return null;
  const recent = samples.filter((s) => s.t > now - NUDGE_WINDOW_MS && s.t <= now);
  if (recent.length < 8) return null;
  const share = (on: (s: FrameSample) => boolean) => recent.filter(on).length / recent.length;
  if (share((s) => !s.face) > 0.6) return 'Move back into the picture';
  if (share((s) => s.light === 'DARK') > 0.6) return 'Add some light in front of you';
  if (share((s) => s.face && s.eye === false) > 0.65) return 'Look at the camera';
  if (share((s) => s.posture === 'SLOUCHING') > 0.6) return 'Sit up a little';
  if (share((s) => s.posture === 'LEANING') > 0.6) return 'Sit straight and centred';
  if (share((s) => (s.motion ?? 0) > THRESHOLDS.motion) > 0.5) return 'Keep still for a moment';
  return null;
}
