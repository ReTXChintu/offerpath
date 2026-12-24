import { appendAudioEvent, type RealtimeConnector, type RealtimeSocket } from '../live/realtime';
import type { TranscriptionPass } from '../practice-call';

import type { CallSide } from './turns';

/**
 * One side of a practice call written down by an OpenAI Realtime
 * transcription-only session (`type: 'transcription'`, GA): the audio goes
 * up as `input_audio_buffer.append`, OpenAI's server VAD cuts it into turns
 * and transcribes each. Never a response: a transcription session has none.
 * The audio goes straight to OpenAI, never through the Offerpath server.
 */

/** What a channel reports, with times on the wall clock (ms). */
export type ChannelEvent =
  | { type: 'started'; side: CallSide; id: string; at: number }
  | { type: 'stopped'; side: CallSide; id: string; at: number }
  | { type: 'delta'; side: CallSide; id: string; text: string }
  | { type: 'completed'; side: CallSide; id: string; text: string }
  | { type: 'failed'; side: CallSide; id: string }
  | { type: 'error'; side: CallSide; message: string };

export interface ChannelHandlers {
  onEvent(event: ChannelEvent): void;
  /** The socket closed without `close()` being called. */
  onDropped(side: CallSide): void;
}

/** PCM16 mono at 24 kHz: bytes per millisecond. */
const BYTES_PER_MS = 48;

const num = (v: unknown): number | null => (typeof v === 'number' ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

export class TranscriptionChannel {
  private socket: RealtimeSocket | null = null;
  /** The wall time of audio millisecond 0 on this connection. */
  private audioZero: number | null = null;
  private connectionNo = 0;
  private closing = false;

  constructor(
    readonly side: CallSide,
    private readonly connector: RealtimeConnector,
    private readonly handlers: ChannelHandlers,
    private readonly now: () => number,
  ) {}

  get open(): boolean {
    return this.socket !== null;
  }

  /** Connects with a fresh pass; the old connection, if any, is closed first. */
  async connect(pass: TranscriptionPass): Promise<void> {
    this.close();
    this.closing = false;
    const no = ++this.connectionNo;
    const socket = await this.connector(pass.url, pass.clientSecret, {
      onMessage: (data) => {
        if (no === this.connectionNo) this.handle(data);
      },
      onClose: () => {
        if (no !== this.connectionNo || this.closing) return;
        this.socket = null;
        this.handlers.onDropped(this.side);
      },
    });
    if (no !== this.connectionNo) {
      socket.close();
      return;
    }
    this.socket = socket;
    this.audioZero = null;
  }

  /** Sends one chunk. The first one on a connection fixes where its audio starts on the clock. */
  send(pcm: Uint8Array): void {
    if (!this.socket) return;
    this.audioZero ??= this.now() - pcm.byteLength / BYTES_PER_MS;
    this.socket.send(JSON.stringify(appendAudioEvent(pcm)));
  }

  close(): void {
    this.closing = true;
    this.connectionNo++;
    const socket = this.socket;
    this.socket = null;
    socket?.close();
  }

  private at(audioMs: number | null): number {
    if (audioMs === null || this.audioZero === null) return this.now();
    return this.audioZero + audioMs;
  }

  private handle(data: string): void {
    let e: Record<string, unknown>;
    try {
      e = JSON.parse(data) as Record<string, unknown>;
    } catch {
      return;
    }
    const side = this.side;
    const item = str(e.item_id);
    const id = item ? `${this.connectionNo}:${item}` : null;
    switch (e.type) {
      case 'input_audio_buffer.speech_started':
        if (id)
          this.handlers.onEvent({ type: 'started', side, id, at: this.at(num(e.audio_start_ms)) });
        break;
      case 'input_audio_buffer.speech_stopped':
        if (id)
          this.handlers.onEvent({ type: 'stopped', side, id, at: this.at(num(e.audio_end_ms)) });
        break;
      case 'conversation.item.input_audio_transcription.delta':
        if (id) this.handlers.onEvent({ type: 'delta', side, id, text: str(e.delta) ?? '' });
        break;
      case 'conversation.item.input_audio_transcription.completed':
        if (id)
          this.handlers.onEvent({ type: 'completed', side, id, text: str(e.transcript) ?? '' });
        break;
      case 'conversation.item.input_audio_transcription.failed':
        if (id) this.handlers.onEvent({ type: 'failed', side, id });
        break;
      case 'error': {
        const error = (e.error ?? {}) as Record<string, unknown>;
        const message = str(error.message) ?? 'OpenAI reported an error.';
        // Nothing to commit is normal with server VAD; not worth a banner.
        if (str(error.code) === 'input_audio_buffer_commit_empty') break;
        this.handlers.onEvent({ type: 'error', side, message });
        break;
      }
      default:
        break;
    }
  }
}
