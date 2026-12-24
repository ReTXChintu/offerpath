import type { FaceFrame, Point, PoseFrame } from '../body-metrics';

/*
 * Landmark fixtures in MediaPipe's layout (normalised image coordinates),
 * built from a few anchor points: a face looking at the camera from the
 * middle of a 640x480 frame, and a person sitting upright below it.
 */

/** A 4x4 column-major rotation about the vertical axis (yaw) then the sideways one (pitch). */
export function rotation(yawDeg: number, pitchDeg = 0): number[] {
  const y = (yawDeg * Math.PI) / 180;
  const p = (pitchDeg * Math.PI) / 180;
  // R = Ry · Rx, row major.
  const cy = Math.cos(y);
  const sy = Math.sin(y);
  const cp = Math.cos(p);
  const sp = Math.sin(p);
  const r = [
    [cy, sy * sp, sy * cp],
    [0, cp, -sp],
    [-sy, cy * sp, cy * cp],
  ];
  // Column major, with a translation the metrics ignore.
  return [
    r[0]![0]!,
    r[1]![0]!,
    r[2]![0]!,
    0,
    r[0]![1]!,
    r[1]![1]!,
    r[2]![1]!,
    0,
    r[0]![2]!,
    r[1]![2]!,
    r[2]![2]!,
    0,
    0,
    0,
    -40,
    1,
  ];
}

/**
 * A face centred at (cx, cy), `width` wide (eye corner to eye corner is
 * half of it), irises shifted by (ix, iy) of the eye's size.
 */
export function face({
  cx = 0.5,
  cy = 0.42,
  width = 0.24,
  yaw = 0,
  pitch = 0,
  ix = 0,
  iy = 0,
  smile = 0.05,
  withMatrix = true,
}: {
  cx?: number;
  cy?: number;
  width?: number;
  yaw?: number;
  pitch?: number;
  ix?: number;
  iy?: number;
  smile?: number;
  withMatrix?: boolean;
} = {}): FaceFrame {
  const lm: Point[] = Array.from({ length: 478 }, () => ({ x: cx, y: cy, z: 0 }));
  const eyeW = width * 0.2;
  const eyeH = width * 0.08;
  const eyeY = cy - width * 0.1;
  const set = (i: number, x: number, y: number) => {
    lm[i] = { x, y, z: 0 };
  };
  // The face's outline sets its box.
  set(10, cx, cy - width * 0.6);
  set(152, cx, cy + width * 0.6);
  set(234, cx - width / 2, cy);
  set(454, cx + width / 2, cy);
  // The right eye (on the left of the picture) and the left eye.
  const rx = cx - width * 0.25;
  const lx = cx + width * 0.25;
  set(33, rx - eyeW / 2, eyeY);
  set(133, rx + eyeW / 2, eyeY);
  set(159, rx, eyeY - eyeH / 2);
  set(145, rx, eyeY + eyeH / 2);
  set(362, lx - eyeW / 2, eyeY);
  set(263, lx + eyeW / 2, eyeY);
  set(386, lx, eyeY - eyeH / 2);
  set(374, lx, eyeY + eyeH / 2);
  set(468, rx + ix * eyeW, eyeY + iy * eyeH);
  set(473, lx + ix * eyeW, eyeY + iy * eyeH);
  // The nose, under the eyes, shifted by the turn.
  set(1, cx + (yaw / 100) * width * 0.5, eyeY + width * 0.5 * (0.6 + pitch / 100));
  return {
    landmarks: lm,
    matrix: withMatrix ? rotation(yaw, pitch) : null,
    blendshapes: { mouthSmileLeft: smile, mouthSmileRight: smile },
  };
}

/** A person sitting with shoulders `shoulderW` wide at height `sy`, ears `headHeight` widths above. */
export function pose({
  sx = 0.5,
  sy = 0.78,
  shoulderW = 0.36,
  headHeight = 0.55,
  tilt = 0,
  noseOffset = 0,
  hand = null,
  visibility = 0.95,
}: {
  sx?: number;
  sy?: number;
  shoulderW?: number;
  headHeight?: number;
  tilt?: number;
  noseOffset?: number;
  hand?: { x: number; y: number } | null;
  visibility?: number;
} = {}): PoseFrame {
  const lm: Point[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 1.2,
    z: 0,
    visibility: 0.05,
  }));
  const set = (i: number, x: number, y: number, v = visibility) => {
    lm[i] = { x, y, z: 0, visibility: v };
  };
  // Pose's "left" is the person's left: on the right of a mirrored-free picture.
  set(11, sx + shoulderW / 2, sy + (tilt * shoulderW) / 2);
  set(12, sx - shoulderW / 2, sy - (tilt * shoulderW) / 2);
  const earY = sy - headHeight * shoulderW;
  set(7, sx + shoulderW * 0.18, earY);
  set(8, sx - shoulderW * 0.18, earY);
  set(0, sx + noseOffset * shoulderW, earY + shoulderW * 0.05);
  if (hand) set(16, hand.x, hand.y, 0.9);
  return { landmarks: lm };
}
