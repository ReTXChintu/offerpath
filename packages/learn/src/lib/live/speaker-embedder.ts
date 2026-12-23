import type * as Ort from 'onnxruntime-web';

import { computeFbank } from './fbank';
import {
  averageVoiceprint,
  bestSimilarity,
  cosineSimilarity,
  judgeTurn,
  l2Normalize,
  speechWindows,
  type SpeakerVerdict,
} from './voice-math';

/**
 * Turns speech into a speaker embedding: a vector that is close (cosine) for
 * the same voice and far for different ones. In the apps it's the WeSpeaker
 * model the phone uses, run with onnxruntime-web over the same fbank
 * features sherpa-onnx computes (`fbank.ts`), so a voiceprint made on either
 * device works on the other. Tests use a fake.
 */
export interface SpeakerEmbedder {
  /** The embedding of `samples16k`: mono, 16 kHz, in [-1, 1]. */
  embed(samples16k: Float32Array): Promise<Float32Array>;
  dispose(): Promise<void>;
}

/** Makes an embedder for the model's bytes. */
export type SpeakerEmbedderFactory = (model: Uint8Array) => SpeakerEmbedder;

/** The parts of onnxruntime-web the embedder uses. */
export type OrtModule = Pick<typeof Ort, 'InferenceSession' | 'Tensor' | 'env'>;

/**
 * onnxruntime-web's WebAssembly build, loaded the first time a voice is
 * recognised (never on the other pages). One thread: a webview served
 * without cross-origin isolation has no SharedArrayBuffer.
 */
export async function loadOrt(): Promise<OrtModule> {
  const ort = await import('onnxruntime-web/wasm');
  ort.env.wasm.numThreads = 1;
  return ort;
}

type Session = Awaited<ReturnType<OrtModule['InferenceSession']['create']>>;

/** [SpeakerEmbedder] on onnxruntime-web; the session starts on the first `embed`. */
export class OrtSpeakerEmbedder implements SpeakerEmbedder {
  private session: Promise<Session> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private disposed = false;
  private ort: OrtModule | null = null;

  constructor(
    private readonly model: Uint8Array,
    private readonly load: () => Promise<OrtModule> = loadOrt,
  ) {}

  private start(): Promise<Session> {
    this.session ??= (async () => {
      const ort = (this.ort = await this.load());
      return ort.InferenceSession.create(this.model, { executionProviders: ['wasm'] });
    })().catch((error: unknown) => {
      // Let the next call try again.
      this.session = null;
      throw error;
    });
    return this.session;
  }

  embed(samples16k: Float32Array): Promise<Float32Array> {
    // One at a time: a turn's work never overlaps the next one's.
    const run = this.queue.then(() => this.embedNow(samples16k));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async embedNow(samples16k: Float32Array): Promise<Float32Array> {
    if (this.disposed) throw new Error('The voice model was closed.');
    const session = await this.start();
    const ort = this.ort;
    if (!ort || this.disposed) throw new Error('The voice model was closed.');
    const feats = computeFbank(samples16k);
    if (feats.frames < 1) throw new Error('Too short to recognise.');
    const input = new ort.Tensor('float32', feats.data, [1, feats.frames, feats.bins]);
    const inputName = session.inputNames[0] ?? 'feats';
    const outputName = session.outputNames[0] ?? 'embs';
    const out = await session.run({ [inputName]: input });
    const embedding = out[outputName];
    if (!embedding) throw new Error('No embedding.');
    return Float32Array.from(embedding.data as Float32Array);
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    const session = this.session;
    this.session = null;
    if (!session) return;
    try {
      await (await session).release();
    } catch {
      // Closing is best effort.
    }
  }
}

/** The default factory. */
export const ortSpeakerEmbedder: SpeakerEmbedderFactory = (model) => new OrtSpeakerEmbedder(model);

/** How many voice examples a session keeps per person (the oldest learned ones go first). */
export const LIVE_MAX_EXAMPLES = 24;

/** A turn's verdict, and its embedding (the windows' average) for learning from it. */
export interface TurnJudgement extends SpeakerVerdict {
  embedding: Float32Array | null;
}

/**
 * The voices of one session: the user's voiceprint and examples (each
 * enrolment take, plus the session's corrections), and the partner's when
 * known (read at the start, learned from clear interviewer turns, or from
 * corrections). The partner's voice lives only in this object, never on the
 * server.
 */
export class LiveVoice {
  /** Normalised. */
  readonly voiceprint: Float32Array;
  /** The voiceprint and the user's examples, normalised. */
  readonly userExamples: Float32Array[];
  /** The partner's examples, normalised. */
  readonly partnerExamples: Float32Array[] = [];
  /** The partner read the sentence at the start. */
  partnerRecorded = false;
  /** Interviewer turns learned from (without a recording). */
  learnedPartnerTurns = 0;
  /** A correction said a turn was the interviewer's. */
  private partnerCorrected = false;

  constructor(
    readonly embedder: SpeakerEmbedder,
    voiceprint: ArrayLike<number>,
    /** At or above it, a turn is the user's. */
    readonly threshold: number,
    examples: readonly ArrayLike<number>[] = [],
  ) {
    this.voiceprint = l2Normalize(voiceprint);
    this.userExamples = [
      this.voiceprint,
      ...examples.filter((e) => e.length === voiceprint.length).map((e) => l2Normalize(e)),
    ];
  }

  /**
   * The partner's voice is known well enough to compare with: they read the
   * sentence, a correction named one of their turns, or two clear turns were
   * learned.
   */
  get knowsPartner(): boolean {
    return (
      this.partnerExamples.length > 0 &&
      (this.partnerRecorded || this.partnerCorrected || this.learnedPartnerTurns >= 2)
    );
  }

  /** How similar `samples16k` is to the user's voice (cosine with the voiceprint, -1 to 1). */
  async similarity(samples16k: Float32Array): Promise<number> {
    return cosineSimilarity(await this.embedder.embed(samples16k), this.voiceprint);
  }

  /** An embedding's best similarity with the user's examples. */
  userScore(embedding: ArrayLike<number>): number {
    return bestSimilarity(embedding, this.userExamples);
  }

  /** An embedding's best similarity with the partner's examples; null while their voice isn't known. */
  partnerScore(embedding: ArrayLike<number>): number | null {
    return this.knowsPartner ? bestSimilarity(embedding, this.partnerExamples) : null;
  }

  /** The embeddings of the speech windows (`speechWindows`), one at a time. */
  async windowEmbeddings(samples16k: Float32Array): Promise<Float32Array[]> {
    const out: Float32Array[] = [];
    for (const window of speechWindows(samples16k)) out.push(await this.embedder.embed(window));
    return out;
  }

  /** Each speech window's best similarity with the user's voice. */
  async windowSimilarities(samples16k: Float32Array): Promise<number[]> {
    return (await this.windowEmbeddings(samples16k)).map((e) => this.userScore(e));
  }

  /** Whose turn `samples16k` is (`judgeTurn`), with its scores and embedding. */
  async judge(samples16k: Float32Array): Promise<TurnJudgement> {
    const embeddings = await this.windowEmbeddings(samples16k);
    const verdict = judgeTurn(
      embeddings.map((e) => ({ user: this.userScore(e), partner: this.partnerScore(e) })),
      this.threshold,
    );
    return { ...verdict, embedding: embeddings.length > 0 ? averageVoiceprint(embeddings) : null };
  }

  /** Whether a turn is all the user's voice. */
  async isUsers(samples16k: Float32Array): Promise<boolean> {
    return (await this.judge(samples16k)).role === 'interviewee';
  }

  /** The examples a recording gives: each speech window's embedding and the whole one's. */
  async examplesOf(samples16k: Float32Array): Promise<Float32Array[]> {
    const windows = await this.windowEmbeddings(samples16k);
    const whole = await this.embedder.embed(samples16k);
    return [...windows, whole].map((e) => l2Normalize(e));
  }

  /** The partner read the sentence: their examples replace any learned ones. */
  setPartner(examples: readonly ArrayLike<number>[]): void {
    this.partnerExamples.length = 0;
    for (const e of examples.slice(-LIVE_MAX_EXAMPLES)) this.partnerExamples.push(l2Normalize(e));
    this.partnerRecorded = this.partnerExamples.length > 0;
  }

  /** Learns from a turn judged the interviewer's with confidence (only without a recording). */
  learnPartner(embedding: ArrayLike<number>): void {
    if (this.partnerRecorded) return;
    push(this.partnerExamples, l2Normalize(embedding));
    this.learnedPartnerTurns++;
  }

  /** A correction: that turn was the interviewer's. */
  addPartnerExample(embedding: ArrayLike<number>): void {
    push(this.partnerExamples, l2Normalize(embedding));
    this.partnerCorrected = true;
  }

  /** A correction: that turn was the user's. The voiceprint itself always stays. */
  addUserExample(embedding: ArrayLike<number>): void {
    this.userExamples.push(l2Normalize(embedding));
    if (this.userExamples.length > LIVE_MAX_EXAMPLES + 1) this.userExamples.splice(1, 1);
  }

  dispose(): Promise<void> {
    return this.embedder.dispose();
  }
}

function push(list: Float32Array[], item: Float32Array): void {
  list.push(item);
  if (list.length > LIVE_MAX_EXAMPLES) list.shift();
}
