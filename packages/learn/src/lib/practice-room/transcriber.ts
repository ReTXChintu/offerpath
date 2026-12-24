import type { RealtimeConnector, RealtimeSocket } from '../live/realtime';
import { appendAudioEvent } from '../live/realtime';

import type { TranscriptionPass } from './api';
import type { PcmSource } from './pcm';

/**
 * One side's captions (`docs/practice-room.md`): an OpenAI Realtime
 * transcription-only session (`?intent=transcription`) that the API set up,
 * fed with that side's audio. OpenAI's voice detection cuts it into
 * segments; each one's text arrives as deltas, then complete.
 *
 * Completions of different segments may arrive out of order, so segments
 * are handed on in the order they were committed. A dropped connection is
 * reopened with a new pass.
 */

export interface TranscriberHandlers {
  /** Someone on this side started speaking. */
  onSpeechStarted(): void;
  /** The segment being spoken, so far (a live caption). */
  onPartial(text: string): void;
  /** A finished segment, in order. */
  onSegment(text: string): void;
  onError(message: string): void;
  /** Connected (true) or trying again (false). */
  onConnection?(connected: boolean): void;
}

export interface SideTranscriberOptions {
  getPass: () => Promise<TranscriptionPass>;
  connect: RealtimeConnector;
  source: PcmSource;
  handlers: TranscriberHandlers;
  reconnectDelayMs?: number;
}

type Json = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

export class SideTranscriber {
  private socket: RealtimeSocket | null = null;
  private stopped = false;
  private sourceStarted = false;
  /** Committed segments in order, with their text once complete. */
  private order: { itemId: string; text: string; done: boolean }[] = [];
  private partials = new Map<string, string>();

  constructor(private readonly options: SideTranscriberOptions) {}

  async start(): Promise<void> {
    this.stopped = false;
    await this.open();
    if (!this.sourceStarted) {
      await this.options.source.start((pcm) => {
        this.socket?.send(JSON.stringify(appendAudioEvent(pcm)));
      });
      this.sourceStarted = true;
    }
  }

  async stop(): Promise<void> {
    this.stopped = true;
    const socket = this.socket;
    this.socket = null;
    socket?.close();
    if (this.sourceStarted) {
      this.sourceStarted = false;
      await this.options.source.stop();
    }
  }

  private async open(attempt = 0): Promise<void> {
    if (this.stopped) return;
    try {
      const pass = await this.options.getPass();
      this.socket = await this.options.connect(pass.url, pass.clientSecret, {
        onMessage: (data) => this.onEvent(data),
        onClose: () => {
          this.socket = null;
          if (this.stopped) return;
          this.options.handlers.onConnection?.(false);
          void this.retry(1);
        },
      });
      this.options.handlers.onConnection?.(true);
    } catch (error) {
      if (this.stopped) return;
      this.options.handlers.onError(
        error instanceof Error ? error.message : 'Could not start the captions.',
      );
      if (attempt === 0) throw error;
      await this.retry(attempt + 1);
    }
  }

  private async retry(attempt: number): Promise<void> {
    if (attempt > 6) return;
    const delay = Math.min(15_000, (this.options.reconnectDelayMs ?? 1_000) * attempt);
    await new Promise((r) => setTimeout(r, delay));
    await this.open(attempt).catch(() => {});
  }

  /** One server event from OpenAI. Public for tests. */
  onEvent(data: string): void {
    let event: Json;
    try {
      event = JSON.parse(data) as Json;
    } catch {
      return;
    }
    const type = str(event.type);
    const itemId = str(event.item_id);
    switch (type) {
      case 'input_audio_buffer.speech_started':
        // Tracked from its commit: a blip too short to commit never is.
        this.options.handlers.onSpeechStarted();
        return;
      case 'input_audio_buffer.committed':
        if (itemId) this.track(itemId);
        return;
      case 'conversation.item.input_audio_transcription.delta': {
        if (!itemId) return;
        this.track(itemId);
        const text = (this.partials.get(itemId) ?? '') + (str(event.delta) ?? '');
        this.partials.set(itemId, text);
        this.options.handlers.onPartial(text);
        return;
      }
      case 'conversation.item.input_audio_transcription.completed':
        if (!itemId) return;
        this.complete(itemId, str(event.transcript) ?? this.partials.get(itemId) ?? '');
        return;
      case 'conversation.item.input_audio_transcription.failed':
        if (itemId) this.complete(itemId, '');
        return;
      case 'error': {
        const error = event.error as Json | undefined;
        const message = str(error?.message);
        // Committing an empty buffer is harmless and expected now and then.
        if (message && !/buffer too small|empty/i.test(message)) {
          this.options.handlers.onError(message);
        }
        return;
      }
      default:
        return;
    }
  }

  private track(itemId: string): void {
    if (!this.order.some((s) => s.itemId === itemId)) {
      this.order.push({ itemId, text: '', done: false });
    }
  }

  private complete(itemId: string, text: string): void {
    this.track(itemId);
    const entry = this.order.find((s) => s.itemId === itemId)!;
    entry.text = text.trim();
    entry.done = true;
    this.partials.delete(itemId);
    // Hand on every finished segment at the front, in order.
    while (this.order[0]?.done) {
      const next = this.order.shift()!;
      if (next.text) this.options.handlers.onSegment(next.text);
    }
    // A segment that never completes must not hold the rest back forever.
    if (this.order.length > 4) {
      const stuck = this.order.shift()!;
      if (stuck.text) this.options.handlers.onSegment(stuck.text);
    }
  }
}
