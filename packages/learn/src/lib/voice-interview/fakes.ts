import type { AnswerRecorder, InterviewerVoice } from './controller';

/** A voice that records what it was asked to say; `finish()` ends the current line. */
export class FakeVoice implements InterviewerVoice {
  said: string[] = [];
  cancelled = 0;
  /** Speak at once instead of waiting for `finish()`. */
  instant = true;
  private resolve: (() => void) | null = null;

  speak(text: string): Promise<void> {
    this.said.push(text);
    if (this.instant) return Promise.resolve();
    return new Promise((r) => {
      this.resolve = r;
    });
  }

  finish(): void {
    this.resolve?.();
    this.resolve = null;
  }

  cancel(): void {
    this.cancelled++;
    this.finish();
  }
}

/** A microphone whose loudness the test sets with `level()`. */
export class FakeRecorder implements AnswerRecorder {
  recording = false;
  starts = 0;
  cancels = 0;
  refuse: Error | null = null;
  nothing = false;
  private onLevel: ((level: number) => void) | null = null;

  async start(onLevel: (level: number) => void): Promise<void> {
    if (this.refuse) throw this.refuse;
    this.recording = true;
    this.starts++;
    this.onLevel = onLevel;
  }

  level(value: number): void {
    if (this.recording) this.onLevel?.(value);
  }

  async stop(): Promise<{ audio: Blob; mimeType: string } | null> {
    this.recording = false;
    if (this.nothing) return null;
    return { audio: new Blob(['audio'], { type: 'audio/webm' }), mimeType: 'audio/webm' };
  }

  cancel(): void {
    if (this.recording) this.cancels++;
    this.recording = false;
  }
}
