import type { AnswerRecorder } from './controller';

/** The microphone could not be opened. */
export class MicUnavailableError extends Error {
  constructor(message = 'Allow the microphone for Offerpath to answer out loud.') {
    super(message);
    this.name = 'MicUnavailableError';
  }
}

/** Speech-friendly capture: the browser's echo cancelling and noise suppression on. */
export const ANSWER_MIC_CONSTRAINTS: MediaTrackConstraints = {
  channelCount: 1,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

/** Opens the microphone (once per interview). */
export async function openMicrophone(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: ANSWER_MIC_CONSTRAINTS });
  } catch {
    throw new MicUnavailableError();
  }
}

function recorderType(): string | undefined {
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(
    (m) => typeof MediaRecorder.isTypeSupported !== 'function' || MediaRecorder.isTypeSupported(m),
  );
}

/**
 * `AnswerRecorder` on the browser: one MediaRecorder per answer over the
 * interview's microphone stream, and its loudness from an AnalyserNode
 * twenty times a second. The audio goes to the server's transcription
 * once, and isn't kept there.
 */
export class BrowserAnswerRecorder implements AnswerRecorder {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly stream: MediaStream) {}

  private analyse(): AnalyserNode {
    if (this.analyser) return this.analyser;
    this.ctx = new AudioContext();
    const source = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    source.connect(this.analyser);
    return this.analyser;
  }

  async start(onLevel: (level: number) => void): Promise<void> {
    this.cancel();
    const analyser = this.analyse();
    if (this.ctx?.state === 'suspended') await this.ctx.resume().catch(() => undefined);
    const type = recorderType();
    const rec = new MediaRecorder(this.stream, type ? { mimeType: type } : undefined);
    this.chunks = [];
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    rec.start(1_000);
    this.recorder = rec;
    const buffer = new Float32Array(analyser.fftSize);
    this.timer = setInterval(() => {
      analyser.getFloatTimeDomainData(buffer);
      let sum = 0;
      for (const x of buffer) sum += x * x;
      onLevel(Math.sqrt(sum / buffer.length));
    }, 50);
  }

  stop(): Promise<{ audio: Blob; mimeType: string } | null> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const rec = this.recorder;
    this.recorder = null;
    if (!rec || rec.state === 'inactive') return Promise.resolve(null);
    return new Promise((resolve) => {
      rec.onstop = () => {
        const mimeType = rec.mimeType || 'audio/webm';
        const audio = new Blob(this.chunks, { type: mimeType });
        this.chunks = [];
        resolve(audio.size > 0 ? { audio, mimeType } : null);
      };
      rec.stop();
    });
  }

  cancel(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const rec = this.recorder;
    this.recorder = null;
    if (rec && rec.state !== 'inactive') {
      rec.onstop = null;
      rec.stop();
    }
    this.chunks = [];
  }

  dispose(): void {
    this.cancel();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.analyser = null;
  }
}

/** A Blob as base64 (for `POST /interview-preps/speech/transcribe`). */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
