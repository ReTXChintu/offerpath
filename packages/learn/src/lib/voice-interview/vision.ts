import type { ApiRequest } from '../../context';
import type { LearnClient } from '../api';
import { sha256Hex } from '../live-practice';

import {
  calibrate,
  DEFAULT_CALIBRATION,
  faceBox,
  lightOf,
  sampleFrame,
  type Calibration,
  type FaceFrame,
  type PoseFrame,
} from './body-metrics';
import type { FrameSample, Light } from './types';

/*
 * The camera's coaching in the webview or the browser: MediaPipe Tasks
 * Vision (Face Landmarker and Pose Landmarker, WebAssembly, Apache-2.0)
 * turns each frame into landmark points, and body-metrics.ts turns the
 * points into numbers. The frames stay in the page: nothing here sends a
 * picture anywhere, and MediaPipe's own usage logging is switched off
 * (`blockVisionTelemetry`).
 */

/** Where the app serves MediaPipe's WebAssembly files from (its own origin). */
export interface VisionWasm {
  loaderUrl: string;
  binaryUrl: string;
}

/** A model as `GET /downloads/vision-models` describes it. */
export interface VisionModelInfo {
  name: 'face' | 'pose';
  fileName: string;
  sizeBytes: number;
  sha256: string;
  url: string;
}

/** Face and pose for one video frame. */
export interface VisionDetectors {
  detect(
    video: HTMLVideoElement,
    timestampMs: number,
  ): { face: FaceFrame | null; pose: PoseFrame | null };
  close(): void;
}

/** The address MediaPipe sends usage statistics to; never reached from Offerpath. */
const TELEMETRY_HOST = 'odml.pa.googleapis.com';

/**
 * A `fetch` that answers MediaPipe's usage logging itself (an empty 204)
 * and passes every other request on. The desktop's CSP blocks it anyway;
 * this keeps the browser app the same.
 */
export function blockVisionTelemetry(base: typeof fetch): typeof fetch {
  const guarded = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    try {
      if (new URL(url, 'http://localhost').hostname === TELEMETRY_HOST) {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
    } catch {
      // not a URL we care about
    }
    return base(input, init);
  }) as typeof fetch & { offerpathGuard?: true };
  guarded.offerpathGuard = true;
  return guarded;
}

function installTelemetryBlock(): void {
  const current = globalThis.fetch as typeof fetch & { offerpathGuard?: true };
  if (typeof current === 'function' && !current.offerpathGuard) {
    globalThis.fetch = blockVisionTelemetry(current.bind(globalThis));
  }
}

const MODEL_CACHE = 'offerpath-vision-models';
const modelKey = (sha: string) => `/__offerpath/vision-model/${sha}`;

/** The API path of a model's file (its `url` is under `/api/v1`, the client's base). */
export function visionModelPath(info: VisionModelInfo): string {
  const i = info.url.indexOf('/downloads/');
  return i >= 0 ? info.url.slice(i) : `/downloads/vision-models/${info.name}/file`;
}

/** A model that downloaded damaged. */
export class VisionModelError extends Error {}

/**
 * The models, from the Cache API when they're there and check out,
 * otherwise downloaded once through the client and kept under their sha256.
 */
export async function loadVisionModels(
  api: ApiRequest,
  client: LearnClient,
  onProgress?: (share: number) => void,
): Promise<{ face: Uint8Array; pose: Uint8Array }> {
  const { models } = await api<{ models: VisionModelInfo[] }>('/downloads/vision-models');
  const cache =
    typeof caches === 'undefined' ? null : await caches.open(MODEL_CACHE).catch(() => null);
  const out: Partial<Record<'face' | 'pose', Uint8Array>> = {};
  let done = 0;
  for (const info of models) {
    const hit = await cache?.match(modelKey(info.sha256));
    let bytes = hit ? new Uint8Array(await hit.arrayBuffer()) : null;
    if (bytes && (await sha256Hex(bytes)) !== info.sha256) bytes = null;
    if (!bytes) {
      if (!client.download) throw new VisionModelError("This app can't download the camera model.");
      bytes = new Uint8Array(
        await client.download(visionModelPath(info), {
          onProgress: (received) =>
            onProgress?.(
              Math.min(1, (done + received / Math.max(1, info.sizeBytes)) / models.length),
            ),
        }),
      );
      if ((await sha256Hex(bytes)) !== info.sha256) {
        throw new VisionModelError(
          "The camera model didn't download properly (its checksum doesn't match). Try again.",
        );
      }
      await cache
        ?.put(
          modelKey(info.sha256),
          new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } }),
        )
        .catch(() => undefined);
    }
    out[info.name] = bytes;
    done++;
    onProgress?.(done / models.length);
  }
  if (!out.face || !out.pose)
    throw new VisionModelError('The server did not offer the camera models.');
  return { face: out.face, pose: out.pose };
}

/** MediaPipe's Face and Pose Landmarkers over the model bytes (GPU when it can, else CPU). */
export async function createVisionDetectors(
  wasm: VisionWasm,
  models: { face: Uint8Array; pose: Uint8Array },
): Promise<VisionDetectors> {
  installTelemetryBlock();
  const vision = await import('@mediapipe/tasks-vision');
  const fileset = { wasmLoaderPath: wasm.loaderUrl, wasmBinaryPath: wasm.binaryUrl };
  const make = async (delegate: 'GPU' | 'CPU') => {
    const face = await vision.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: models.face, delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    });
    const pose = await vision.PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: models.pose, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
    });
    return { face, pose };
  };
  let tasks: Awaited<ReturnType<typeof make>>;
  try {
    tasks = await make('GPU');
  } catch {
    tasks = await make('CPU');
  }
  return {
    detect(video, ts) {
      const f = tasks.face.detectForVideo(video, ts);
      const p = tasks.pose.detectForVideo(video, ts);
      const landmarks = f.faceLandmarks[0];
      const blend = f.faceBlendshapes?.[0]?.categories;
      const face: FaceFrame | null = landmarks
        ? {
            landmarks,
            matrix: f.facialTransformationMatrixes?.[0]?.data ?? null,
            blendshapes: blend
              ? Object.fromEntries(blend.map((c) => [c.categoryName, c.score]))
              : null,
          }
        : null;
      const poseLm = p.landmarks[0];
      return { face, pose: poseLm ? { landmarks: poseLm } : null };
    },
    close() {
      tasks.face.close();
      tasks.pose.close();
    },
  };
}

/** A small grid of brightness values from the video (no picture is kept). */
function lumaGrid(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  w = 32,
  h = 24,
): Uint8ClampedArray | null {
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, w, h);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8ClampedArray(w * h);
  for (let i = 0; i < out.length; i++) {
    out[i] =
      0.299 * (rgba[i * 4] ?? 0) + 0.587 * (rgba[i * 4 + 1] ?? 0) + 0.114 * (rgba[i * 4 + 2] ?? 0);
  }
  ctx.clearRect(0, 0, w, h);
  return out;
}

/**
 * Watches the camera a few times a second while the interview runs and
 * keeps one `FrameSample` per look: numbers and labels, never a picture.
 */
export class BodyLanguageTracker {
  readonly samples: FrameSample[] = [];
  calibration: Calibration = DEFAULT_CALIBRATION;
  private timer: ReturnType<typeof setInterval> | null = null;
  private previousPose: PoseFrame | null = null;
  private lastTs = 0;
  private ticks = 0;
  private lastLight: Light | null = null;
  private readonly canvas: HTMLCanvasElement | null =
    typeof document !== 'undefined' ? document.createElement('canvas') : null;
  private listeners = new Set<(s: FrameSample) => void>();

  constructor(
    private readonly detectors: VisionDetectors,
    private readonly video: HTMLVideoElement,
    private readonly now: () => number,
  ) {}

  /** Each new sample (the live nudges and the setup preview listen). */
  onSample(listener: (s: FrameSample) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private frame(): { face: FaceFrame | null; pose: PoseFrame | null } | null {
    if (this.video.readyState < 2 || this.video.videoWidth === 0) return null;
    // MediaPipe wants strictly increasing timestamps.
    const ts = Math.max(this.lastTs + 1, performance.now());
    this.lastTs = ts;
    try {
      return this.detectors.detect(this.video, ts);
    } catch {
      return null;
    }
  }

  /** "Sit the way you'd sit in an interview, and look at the camera." */
  async calibrate(ms = 3_000): Promise<Calibration> {
    const frames: { face: FaceFrame | null; pose: PoseFrame | null }[] = [];
    const until = performance.now() + ms;
    while (performance.now() < until) {
      const f = this.frame();
      if (f && (f.face || f.pose)) frames.push(f);
      await new Promise((r) => setTimeout(r, 150));
    }
    if (frames.length >= 5) this.calibration = calibrate(frames);
    return this.calibration;
  }

  start(intervalMs = 250): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), intervalMs);
  }

  private tick(): void {
    const f = this.frame();
    if (!f) return;
    this.ticks++;
    // The light changes slowly: once a second is plenty.
    if (this.ticks % 4 === 1 && this.canvas) {
      const luma = lumaGrid(this.video, this.canvas);
      if (luma) this.lastLight = lightOf(luma, 32, 24, f.face ? faceBox(f.face) : null);
    }
    const sample = sampleFrame({
      t: this.now(),
      face: f.face,
      pose: f.pose,
      previousPose: this.previousPose,
      calibration: this.calibration,
      light: this.lastLight,
    });
    this.previousPose = f.pose;
    this.samples.push(sample);
    for (const l of this.listeners) l(sample);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  dispose(): void {
    this.stop();
    this.listeners.clear();
    this.detectors.close();
  }
}

/** Opens the camera (no microphone: that's the answer recorder's). */
export async function openCamera(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    video: {
      width: { ideal: 640 },
      height: { ideal: 480 },
      facingMode: 'user',
      frameRate: { ideal: 15 },
    },
    audio: false,
  });
}
