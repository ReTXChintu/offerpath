/**
 * Raw audio from a `MediaStream` for OpenAI Realtime: PCM16 little-endian,
 * 24 kHz, mono, about 100 ms a chunk, through live practice's AudioWorklet
 * (`dist/pcm-capture.worklet.js`, loaded by URL from the app's own origin).
 * In a practice room there are two: the user's microphone, and the friend's
 * audio as it arrives over the call.
 */
export interface PcmSource {
  start(onAudio: (pcm: Uint8Array) => void): Promise<void>;
  stop(): Promise<void>;
}

function workletUrl(): string {
  return new URL('./pcm-capture.worklet.js', import.meta.url).href;
}

/**
 * `PcmSource` on a stream's audio. Chromium only feeds a remote WebRTC
 * stream into Web Audio while the stream is also playing in a media
 * element; the call view plays it, so that holds.
 */
export class StreamPcmSource implements PcmSource {
  private context: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;

  constructor(private readonly stream: MediaStream) {}

  async start(onAudio: (pcm: Uint8Array) => void): Promise<void> {
    await this.stop();
    const audio = this.stream.getAudioTracks();
    if (audio.length === 0) throw new Error('There is no audio to listen to.');
    // Only the audio: a stream with video would work too, but this keeps it plain.
    const stream = new MediaStream(audio);
    let context: AudioContext;
    try {
      context = new AudioContext({ sampleRate: 24_000, latencyHint: 'interactive' });
    } catch {
      context = new AudioContext({ latencyHint: 'interactive' });
    }
    this.context = context;
    try {
      await context.audioWorklet.addModule(workletUrl());
      let source: MediaStreamAudioSourceNode;
      try {
        source = context.createMediaStreamSource(stream);
      } catch {
        // Firefox: a stream can't feed a context at another rate.
        await context.close();
        context = new AudioContext({ latencyHint: 'interactive' });
        this.context = context;
        await context.audioWorklet.addModule(workletUrl());
        source = context.createMediaStreamSource(stream);
      }
      const node = new AudioWorkletNode(context, 'offerpath-pcm-capture', {
        numberOfInputs: 1,
        numberOfOutputs: 0,
        channelCount: 1,
        channelCountMode: 'explicit',
      });
      node.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
        onAudio(new Uint8Array(event.data));
      };
      source.connect(node);
      this.source = source;
      this.node = node;
      if (context.state === 'suspended') await context.resume();
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  async stop(): Promise<void> {
    const { node, source, context } = this;
    this.node = null;
    this.source = null;
    this.context = null;
    if (node) {
      node.port.onmessage = null;
      node.disconnect();
    }
    source?.disconnect();
    if (context && context.state !== 'closed') {
      try {
        await context.close();
      } catch {
        // Already closing.
      }
    }
  }
}

/** The loudness of a stream, 0-1, for the friend's mic test. */
export function startLevelMeter(stream: MediaStream, onLevel: (level: number) => void): () => void {
  const context = new AudioContext();
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  source.connect(analyser);
  const data = new Uint8Array(analyser.fftSize);
  let frame = 0;
  const loop = () => {
    analyser.getByteTimeDomainData(data);
    let peak = 0;
    for (const v of data) peak = Math.max(peak, Math.abs(v - 128) / 128);
    onLevel(Math.min(1, peak * 1.6));
    frame = requestAnimationFrame(loop);
  };
  loop();
  return () => {
    cancelAnimationFrame(frame);
    source.disconnect();
    void context.close().catch(() => {});
  };
}
