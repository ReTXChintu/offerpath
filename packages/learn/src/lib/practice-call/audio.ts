import type { CallSide } from './turns';

/**
 * Both sides of a call as raw audio (`docs/practice-call.md`): the default
 * output device by WASAPI loopback (the friend, through the call app) and
 * the microphone (the user), each as PCM16 little-endian, 24 kHz, mono,
 * about 100 ms per chunk. The desktop captures both in Rust on one clock
 * (`practice_call.rs`); the web app has no capture. Tests use a fake.
 */
export interface CallAudioCapture {
  /** Whether this computer can capture a call; `reason` says why not ("needs Windows"). */
  supported(): Promise<{ supported: boolean; reason: string | null }>;
  /** Starts both captures; `onAudio` gets each chunk with its side. */
  start(onAudio: (side: CallSide, pcm: Uint8Array) => void): Promise<void>;
  /** Stops both; no more chunks arrive. */
  stop(): Promise<void>;
}

/** The first byte of each chunk the desktop sends: which side it is. */
export const SIDE_TAG: Record<CallSide, number> = { friend: 0, you: 1 };

/** A chunk from the desktop's channel (side tag, then PCM16) split into its side and audio. */
export function untagChunk(bytes: Uint8Array): { side: CallSide; pcm: Uint8Array } | null {
  if (bytes.byteLength < 3) return null;
  const tag = bytes[0];
  const side: CallSide | null =
    tag === SIDE_TAG.friend ? 'friend' : tag === SIDE_TAG.you ? 'you' : null;
  if (!side) return null;
  return { side, pcm: bytes.subarray(1) };
}

/** A capture that does nothing, for tests. `speak` sends a chunk as if it were heard. */
export class FakeCallAudio implements CallAudioCapture {
  onAudio: ((side: CallSide, pcm: Uint8Array) => void) | null = null;
  starts = 0;
  stops = 0;
  unsupported: string | null = null;
  failStart: Error | null = null;

  async supported() {
    return { supported: this.unsupported === null, reason: this.unsupported };
  }

  async start(onAudio: (side: CallSide, pcm: Uint8Array) => void): Promise<void> {
    if (this.failStart) throw this.failStart;
    this.starts++;
    this.onAudio = onAudio;
  }

  async stop(): Promise<void> {
    this.stops++;
    this.onAudio = null;
  }

  get on(): boolean {
    return this.onAudio !== null;
  }

  /** 100 ms of audio at a constant level on one side. */
  chunk(side: CallSide, level = 0.3): void {
    const pcm = new Uint8Array(4800);
    const view = new DataView(pcm.buffer);
    for (let i = 0; i < 2400; i++) view.setInt16(i * 2, Math.round(level * 32767), true);
    this.onAudio?.(side, pcm);
  }
}
