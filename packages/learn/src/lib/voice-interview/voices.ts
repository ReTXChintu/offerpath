import type { RealtimeConnector, RealtimeSocket } from '../live/realtime';

import type { InterviewerVoice } from './controller';

/*
 * The interviewer's voice. By default the system's own text to speech in
 * the webview (`speechSynthesis`), preferring a natural English voice when
 * one is installed: no AI provider, and it works offline with a local
 * voice. Optionally ("Natural voice"), an OpenAI Realtime session on the
 * user's own key that only reads the words aloud (OpenAI's speech endpoint
 * and its tts models shut down on 2027-01-06).
 */

/** What a voice looks like to us (the browser's SpeechSynthesisVoice). */
export interface VoiceInfo {
  name: string;
  lang: string;
  localService: boolean;
  default?: boolean;
}

/**
 * The best English voice: a natural or neural one first (Edge and WebView2
 * have "Microsoft Aria Online (Natural)" and friends), then any English
 * voice on the device. Null when there's no English voice.
 */
export function pickVoice<T extends VoiceInfo>(
  voices: readonly T[],
  preferLocal = false,
): T | null {
  const score = (v: VoiceInfo) => {
    if (!/^en([-_]|$)/i.test(v.lang)) return -1;
    let s = 1;
    if (/natural/i.test(v.name)) s += 6;
    if (/neural|premium|enhanced/i.test(v.name)) s += 4;
    if (/online/i.test(v.name)) s += 2;
    if (/google/i.test(v.name)) s += 1;
    if (/^en[-_](US|GB|IN|AU)$/i.test(v.lang)) s += 1;
    if (v.localService) s += preferLocal ? 10 : 0;
    return s;
  };
  let best: T | null = null;
  let bestScore = -1;
  for (const v of voices) {
    const s = score(v);
    if (s > bestScore) {
      best = v;
      bestScore = s;
    }
  }
  return bestScore > 0 ? best : null;
}

/** Sentences, so a long turn isn't cut off (Chromium stops long utterances). */
export function sentences(text: string, max = 220): string[] {
  const parts = text.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) ?? [text];
  const out: string[] = [];
  for (const raw of parts) {
    const p = raw.trim();
    if (!p) continue;
    if (p.length <= max) {
      out.push(p);
      continue;
    }
    // A very long sentence: at commas.
    let rest = p;
    while (rest.length > max) {
      const cut = rest.lastIndexOf(',', max);
      const at = cut > max / 3 ? cut + 1 : max;
      out.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

/** The system's own voice, in the webview. */
export class SystemVoice implements InterviewerVoice {
  private cancelled = false;
  private failedVoice: string | null = null;

  constructor(
    private readonly synth: SpeechSynthesis | null = typeof window !== 'undefined'
      ? (window.speechSynthesis ?? null)
      : null,
  ) {}

  /** Whether this webview can speak at all. */
  static available(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  private async voices(): Promise<SpeechSynthesisVoice[]> {
    const synth = this.synth;
    if (!synth) return [];
    const now = synth.getVoices();
    if (now.length > 0) return now;
    // Voices load after the page; wait for them a moment.
    return new Promise((resolve) => {
      const done = () => resolve(synth.getVoices());
      synth.addEventListener?.('voiceschanged', done, { once: true });
      setTimeout(done, 1_000);
    });
  }

  /** The voice it will use, for the setup screen. */
  async chosen(): Promise<SpeechSynthesisVoice | null> {
    const all = await this.voices();
    const usable = this.failedVoice ? all.filter((v) => v.name !== this.failedVoice) : all;
    return pickVoice(usable, this.failedVoice !== null);
  }

  async speak(text: string): Promise<void> {
    const synth = this.synth;
    if (!synth || !text.trim()) return;
    this.cancelled = false;
    synth.cancel();
    const voice = await this.chosen();
    for (const line of sentences(text)) {
      if (this.cancelled) return;
      const ok = await this.say(line, voice);
      if (!ok && voice && !voice.localService && !this.cancelled) {
        // An online voice without the internet: a voice on this computer.
        this.failedVoice = voice.name;
        await this.say(line, await this.chosen());
      }
    }
  }

  private say(line: string, voice: SpeechSynthesisVoice | null): Promise<boolean> {
    const synth = this.synth!;
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(line);
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      } else {
        u.lang = 'en-US';
      }
      u.rate = 0.98;
      // Some engines never fire `end`: give up after a generous time.
      const guard = setTimeout(() => resolve(true), 4_000 + line.length * 120);
      u.onend = () => {
        clearTimeout(guard);
        resolve(true);
      };
      u.onerror = (e) => {
        clearTimeout(guard);
        resolve(
          (e as SpeechSynthesisErrorEvent).error === 'interrupted' ||
            (e as SpeechSynthesisErrorEvent).error === 'canceled',
        );
      };
      synth.speak(u);
    });
  }

  cancel(): void {
    this.cancelled = true;
    this.synth?.cancel();
  }
}

/** Plays 24 kHz PCM16 chunks one after another. */
export interface PcmPlayer {
  play(pcm: Int16Array): void;
  /** Resolves when everything queued has played. */
  drained(): Promise<void>;
  stop(): void;
  close(): void;
}

/** `PcmPlayer` on the Web Audio API. */
export class WebAudioPlayer implements PcmPlayer {
  private ctx: AudioContext | null = null;
  private nextAt = 0;
  private sources: AudioBufferSourceNode[] = [];

  private context(): AudioContext {
    this.ctx ??= new AudioContext();
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  play(pcm: Int16Array): void {
    if (pcm.length === 0) return;
    const ctx = this.context();
    const buffer = ctx.createBuffer(1, pcm.length, 24_000);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) data[i] = (pcm[i] ?? 0) / 32_768;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    const at = Math.max(ctx.currentTime + 0.02, this.nextAt);
    source.start(at);
    this.nextAt = at + buffer.duration;
    this.sources.push(source);
    source.onended = () => {
      this.sources = this.sources.filter((s) => s !== source);
    };
  }

  drained(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return Promise.resolve();
    const left = Math.max(0, this.nextAt - ctx.currentTime);
    return new Promise((r) => setTimeout(r, left * 1000 + 50));
  }

  stop(): void {
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        // already stopped
      }
    }
    this.sources = [];
    this.nextAt = 0;
  }

  close(): void {
    this.stop();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }
}

/** A pass to the speak-only Realtime session (`POST /mock-interviews/:id/voice`). */
export interface VoicePass {
  clientSecret: string;
  url: string;
}

/** The request that reads one line aloud: out of band, with only that line as input. */
export function readAloudEvent(text: string, id: string): Record<string, unknown> {
  return {
    type: 'response.create',
    response: {
      conversation: 'none',
      output_modalities: ['audio'],
      metadata: { offerpath_line: id },
      input: [
        {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text }],
        },
      ],
    },
  };
}

function decodePcm(base64: string): Int16Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
}

/**
 * The natural voice: OpenAI reads each line aloud on the user's key. Any
 * failure (no key, no connection, a refused request) switches to the
 * system's voice for the rest of the interview, and says so once.
 */
export class OpenAIVoice implements InterviewerVoice {
  private socket: RealtimeSocket | null = null;
  private connecting: Promise<RealtimeSocket> | null = null;
  private broken = false;
  private line = 0;
  private waiting: { id: string; resolve: () => void; reject: (e: Error) => void } | null = null;

  constructor(
    private readonly getPass: () => Promise<VoicePass>,
    private readonly connect: RealtimeConnector,
    private readonly fallback: InterviewerVoice,
    private readonly player: PcmPlayer = new WebAudioPlayer(),
    private readonly onFallback: (reason: string) => void = () => undefined,
  ) {}

  private open(): Promise<RealtimeSocket> {
    if (this.socket) return Promise.resolve(this.socket);
    this.connecting ??= (async () => {
      const pass = await this.getPass();
      const socket = await this.connect(pass.url, pass.clientSecret, {
        onMessage: (data) => this.onMessage(data),
        onClose: () => {
          this.socket = null;
          this.waiting?.reject(new Error('The voice connection closed.'));
        },
      });
      this.socket = socket;
      return socket;
    })().finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  private onMessage(data: string): void {
    let event: {
      type?: string;
      delta?: string;
      response?: { metadata?: Record<string, string>; status?: string };
      error?: { message?: string };
    };
    try {
      event = JSON.parse(data);
    } catch {
      return;
    }
    if (!this.waiting) return;
    if (event.type === 'response.output_audio.delta' && event.delta) {
      this.player.play(decodePcm(event.delta));
    } else if (event.type === 'response.done') {
      const w = this.waiting;
      if (event.response?.status && event.response.status !== 'completed') {
        w.reject(new Error(`The voice stopped (${event.response.status}).`));
      } else {
        void this.player.drained().then(w.resolve);
      }
    } else if (event.type === 'error') {
      this.waiting.reject(new Error(event.error?.message ?? 'The voice failed.'));
    }
  }

  async speak(text: string): Promise<void> {
    if (!text.trim()) return;
    if (this.broken) return this.fallback.speak(text);
    try {
      const socket = await this.open();
      const id = `l${++this.line}`;
      await new Promise<void>((resolve, reject) => {
        this.waiting = { id, resolve, reject };
        socket.send(JSON.stringify(readAloudEvent(text, id)));
      });
      this.waiting = null;
    } catch (error) {
      this.waiting = null;
      this.player.stop();
      this.broken = true;
      this.onFallback(error instanceof Error ? error.message : String(error));
      await this.fallback.speak(text);
    }
  }

  cancel(): void {
    this.player.stop();
    this.fallback.cancel();
    if (this.waiting) {
      this.socket?.send(JSON.stringify({ type: 'response.cancel' }));
      const w = this.waiting;
      this.waiting = null;
      w.resolve();
    }
  }

  dispose(): void {
    this.cancel();
    this.socket?.close();
    this.socket = null;
    this.player.close();
  }
}
