import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { connectBrowserRealtime, type RealtimeConnector } from '../../lib/live/realtime';
import type { AnswerRecorder, InterviewerVoice } from '../../lib/voice-interview/controller';
import { BrowserAnswerRecorder, openMicrophone } from '../../lib/voice-interview/recorder';
import {
  createVisionDetectors,
  loadVisionModels,
  openCamera,
  type VisionDetectors,
  type VisionWasm,
} from '../../lib/voice-interview/vision';
import { SystemVoice } from '../../lib/voice-interview/voices';

/**
 * What a voice mock interview needs from the host and the browser: the
 * system voice, the microphone, the camera, MediaPipe's WebAssembly files
 * (served by the app from its own origin) and the socket to OpenAI for the
 * natural voice. Tests swap in fakes.
 */
export interface VoiceInterviewDeps {
  /** Where the app serves MediaPipe's WebAssembly; null: no camera coaching here. */
  visionWasm: VisionWasm | null;
  createSystemVoice: () => InterviewerVoice;
  openMicrophone: () => Promise<MediaStream>;
  createRecorder: (mic: MediaStream) => AnswerRecorder;
  openCamera: () => Promise<MediaStream>;
  loadModels: typeof loadVisionModels;
  createDetectors: (
    wasm: VisionWasm,
    models: { face: Uint8Array; pose: Uint8Array },
  ) => Promise<VisionDetectors>;
  connect: RealtimeConnector;
  /** Whether this page may use the microphone and camera (a secure context). */
  canUseMedia: () => boolean;
}

export function canUseMedia(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext === true &&
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof window.MediaRecorder === 'function'
  );
}

const DEFAULTS: VoiceInterviewDeps = {
  visionWasm: null,
  createSystemVoice: () => new SystemVoice(),
  openMicrophone,
  createRecorder: (mic) => new BrowserAnswerRecorder(mic),
  openCamera,
  loadModels: loadVisionModels,
  createDetectors: createVisionDetectors,
  connect: connectBrowserRealtime,
  canUseMedia,
};

const Ctx = createContext<Partial<VoiceInterviewDeps> | null>(null);

/** The host gives `visionWasm`; tests replace the rest. */
export function VoiceInterviewDepsProvider({
  deps,
  children,
}: {
  deps: Partial<VoiceInterviewDeps>;
  children: ReactNode;
}) {
  return <Ctx.Provider value={deps}>{children}</Ctx.Provider>;
}

export function useVoiceInterviewDeps(): VoiceInterviewDeps {
  const overrides = useContext(Ctx);
  return useMemo(() => ({ ...DEFAULTS, ...overrides }), [overrides]);
}
