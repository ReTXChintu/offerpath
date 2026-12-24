import { describe, expect, it } from 'vitest';

import { face, pose, rotation } from './__fixtures__/frames';
import {
  calibrate,
  classifyPosture,
  DEFAULT_CALIBRATION,
  framingOf,
  handNearFace,
  headPoseFromLandmarks,
  headPoseFromMatrix,
  irisOffset,
  lightOf,
  lookingAtCamera,
  motionBetween,
  nudge,
  sampleFrame,
  smiling,
  summarizeCamera,
} from './body-metrics';
import type { FrameSample } from './types';

describe('head pose', () => {
  it('reads yaw and pitch from the transform', () => {
    const straight = headPoseFromMatrix(rotation(0, 0));
    expect(straight.yaw).toBeCloseTo(0);
    expect(straight.pitch).toBeCloseTo(0);
    expect(headPoseFromMatrix(rotation(30, 0)).yaw).toBeCloseTo(30);
    expect(headPoseFromMatrix(rotation(0, -20)).pitch).toBeCloseTo(-20);
  });

  it('estimates them from the points without a transform', () => {
    const turned = headPoseFromLandmarks(face({ yaw: 30 }).landmarks)!;
    expect(turned.yaw).toBeGreaterThan(20);
    expect(Math.abs(headPoseFromLandmarks(face().landmarks)!.yaw)).toBeLessThan(2);
  });
});

describe('eye contact', () => {
  it('counts a face turned to the camera with the irises in the middle', () => {
    expect(irisOffset(face().landmarks)).toEqual({ x: 0, y: 0 });
    expect(lookingAtCamera(face())).toBe(true);
  });

  it('is lost when the head turns or the eyes look away', () => {
    expect(lookingAtCamera(face({ yaw: 25 }))).toBe(false);
    expect(lookingAtCamera(face({ pitch: -25 }))).toBe(false);
    expect(lookingAtCamera(face({ ix: 0.3 }))).toBe(false);
  });

  it('is measured against the calibration', () => {
    // A laptop camera below eye level: the person looks down at it.
    const cal = { ...DEFAULT_CALIBRATION, pitch: -18 };
    expect(lookingAtCamera(face({ pitch: -18 }))).toBe(false);
    expect(lookingAtCamera(face({ pitch: -18 }), cal)).toBe(true);
  });
});

describe('posture', () => {
  it('is upright, slouching, leaning or away', () => {
    expect(classifyPosture(pose())).toBe('UPRIGHT');
    expect(classifyPosture(pose({ headHeight: 0.35 }))).toBe('SLOUCHING');
    expect(classifyPosture(pose({ tilt: 0.25 }))).toBe('LEANING');
    expect(classifyPosture(pose({ noseOffset: 0.4 }))).toBe('LEANING');
    expect(classifyPosture(pose({ visibility: 0.1 }))).toBe('AWAY');
    expect(classifyPosture(null)).toBe('AWAY');
  });

  it('compares with how the person sat at the start', () => {
    const frames = Array.from({ length: 10 }, () => ({
      face: face(),
      pose: pose({ headHeight: 0.7 }),
    }));
    const cal = calibrate(frames);
    expect(cal.headHeight).toBeCloseTo(0.7);
    expect(cal.size).toBeCloseTo(0.36);
    // 0.55 is upright for most people, but this person sat taller.
    expect(classifyPosture(pose({ headHeight: 0.55 }), cal)).toBe('SLOUCHING');
    // Leaning into the camera: the shoulders look much wider.
    expect(classifyPosture(pose({ headHeight: 0.7, shoulderW: 0.5 }), cal)).toBe('LEANING');
    expect(classifyPosture(pose({ headHeight: 0.7 }), cal)).toBe('UPRIGHT');
  });
});

describe('expression, hands, movement, framing and light', () => {
  it('reads a smile from the blendshapes', () => {
    expect(smiling(face({ smile: 0.7 }))).toBe(true);
    expect(smiling(face({ smile: 0.1 }))).toBe(false);
    expect(smiling({ landmarks: [], blendshapes: null })).toBeNull();
  });

  it('sees a hand near the face', () => {
    expect(handNearFace(pose({ hand: { x: 0.52, y: 0.6 } }))).toBe(true);
    expect(handNearFace(pose({ hand: { x: 0.9, y: 0.95 } }))).toBe(false);
    expect(handNearFace(pose())).toBe(false);
  });

  it('measures movement in shoulder widths', () => {
    expect(motionBetween(pose(), pose())).toBeCloseTo(0);
    expect(motionBetween(pose(), pose({ sx: 0.536 }))).toBeCloseTo(0.1);
    expect(motionBetween(null, pose())).toBeNull();
  });

  it('checks the framing', () => {
    expect(framingOf(face())).toBe('GOOD');
    expect(framingOf(face({ width: 0.6 }))).toBe('TOO_CLOSE');
    expect(framingOf(face({ width: 0.08 }))).toBe('TOO_FAR');
    expect(framingOf(face({ cx: 0.85 }))).toBe('OFF_CENTRE');
    expect(framingOf(null)).toBe('NO_FACE');
  });

  it('checks the light', () => {
    const grid = (fill: (x: number, y: number) => number) =>
      Array.from({ length: 24 * 32 }, (_, i) => fill((i % 32) / 32, Math.floor(i / 32) / 24));
    const box = { x: 0.35, y: 0.25, w: 0.3, h: 0.35 };
    const inBox = (x: number, y: number) =>
      x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
    expect(
      lightOf(
        grid(() => 130),
        32,
        24,
        box,
      ),
    ).toBe('GOOD');
    expect(
      lightOf(
        grid(() => 30),
        32,
        24,
        box,
      ),
    ).toBe('DARK');
    expect(
      lightOf(
        grid((x, y) => (inBox(x, y) ? 50 : 220)),
        32,
        24,
        box,
      ),
    ).toBe('BACKLIT');
  });
});

const sample = (t: number, over: Partial<FrameSample> = {}): FrameSample => ({
  t,
  face: true,
  eye: true,
  posture: 'UPRIGHT',
  smile: false,
  motion: 0.01,
  handNearFace: false,
  framing: 'GOOD',
  light: 'GOOD',
  ...over,
});

/** Four samples a second for `seconds`, from `start` ms. */
const run = (
  start: number,
  seconds: number,
  over: (i: number) => Partial<FrameSample> = () => ({}),
) => Array.from({ length: seconds * 4 }, (_, i) => sample(start + i * 250, over(i)));

describe('summarizeCamera', () => {
  it('turns an answer’s samples into percentages, moments and a timeline', () => {
    const samples = [
      ...run(0, 4), // looking, upright
      ...run(4_000, 4, () => ({ eye: false, posture: 'SLOUCHING' })),
      ...run(8_000, 2, () => ({ motion: 0.2, handNearFace: true, smile: true })),
    ];
    const cam = summarizeCamera(samples, 0, 10_000)!;
    expect(cam.samples).toBe(40);
    expect(cam.faceVisiblePct).toBe(100);
    expect(cam.eyeContactPct).toBe(60);
    expect(cam.uprightPct).toBe(60);
    expect(cam.smilePct).toBe(20);
    expect(cam.fidgetMoments).toBe(1);
    expect(cam.faceTouches).toBe(1);
    expect(cam.longestFlatMs).toBe(7_750);
    expect(cam.framing).toBe('GOOD');
    expect(cam.timeline).toHaveLength(10);
    expect(cam.timeline[0]).toEqual({ t: 0, posture: 'UPRIGHT', eye: true, fidget: false });
    expect(cam.timeline[5]).toEqual({ t: 5, posture: 'SLOUCHING', eye: false, fidget: false });
    expect(cam.timeline[9]!.fidget).toBe(true);
  });

  it('only takes samples inside the answer, and is null without any', () => {
    const samples = run(0, 10);
    expect(summarizeCamera(samples, 5_000, 6_000)!.samples).toBe(5);
    expect(summarizeCamera(samples, 20_000, 30_000)).toBeNull();
  });

  it('leaves eye contact and smiling out when no face was seen', () => {
    const cam = summarizeCamera(
      run(0, 2, () => ({
        face: false,
        eye: null,
        smile: null,
        posture: 'AWAY',
        framing: 'NO_FACE',
      })),
      0,
      2_000,
    )!;
    expect(cam.faceVisiblePct).toBe(0);
    expect(cam.eyeContactPct).toBeNull();
    expect(cam.uprightPct).toBeNull();
    expect(cam.smilePct).toBeNull();
    expect(cam.framing).toBe('NO_FACE');
  });
});

describe('sampleFrame', () => {
  it('measures one frame', () => {
    const s = sampleFrame({
      t: 100,
      face: face({ smile: 0.8 }),
      pose: pose(),
      previousPose: pose(),
      calibration: DEFAULT_CALIBRATION,
      light: 'GOOD',
    });
    expect(s).toMatchObject({
      t: 100,
      face: true,
      eye: true,
      posture: 'UPRIGHT',
      smile: true,
      handNearFace: false,
      framing: 'GOOD',
      light: 'GOOD',
    });
    expect(s.motion).toBeCloseTo(0);
  });

  it('copes with nothing in the picture', () => {
    const s = sampleFrame({
      t: 0,
      face: null,
      pose: null,
      previousPose: null,
      calibration: DEFAULT_CALIBRATION,
    });
    expect(s).toMatchObject({
      face: false,
      eye: null,
      smile: null,
      posture: 'AWAY',
      framing: 'NO_FACE',
      motion: null,
    });
  });
});

describe('nudge', () => {
  it('says one thing about a clear problem', () => {
    const samples = run(0, 6, () => ({ eye: false }));
    expect(nudge(samples, 6_000, null)).toBe('Look at the camera');
    expect(
      nudge(
        run(0, 6, () => ({ posture: 'SLOUCHING' })),
        6_000,
        null,
      ),
    ).toBe('Sit up a little');
    expect(
      nudge(
        run(0, 6, () => ({ face: false })),
        6_000,
        null,
      ),
    ).toBe('Move back into the picture');
  });

  it('stays quiet when all is well, and for 30 s after a hint', () => {
    expect(nudge(run(0, 6), 6_000, null)).toBeNull();
    const samples = run(0, 40, () => ({ eye: false }));
    expect(nudge(samples, 20_000, 0)).toBeNull();
    expect(nudge(samples, 31_000, 0)).toBe('Look at the camera');
  });

  it('waits for enough samples', () => {
    expect(
      nudge(
        run(0, 1, () => ({ eye: false })),
        1_000,
        null,
      ),
    ).toBeNull();
  });
});
