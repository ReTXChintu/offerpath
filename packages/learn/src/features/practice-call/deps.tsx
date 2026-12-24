import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { useLearnClient } from '../../context';
import { connectBrowserRealtime, type RealtimeConnector } from '../../lib/live/realtime';
import type { CallAudioCapture } from '../../lib/practice-call/audio';

/**
 * What a practice call needs from the host: the capture of both sides (the
 * desktop's, through its client; none in the web app) and the socket to
 * OpenAI. Tests swap in fakes.
 */
export interface PracticeCallDeps {
  /** Null where this app can't hear a call (the web app). */
  audio: CallAudioCapture | null;
  connect: RealtimeConnector;
}

const PracticeCallDepsContext = createContext<Partial<PracticeCallDeps> | null>(null);

export function PracticeCallDepsProvider({
  deps,
  children,
}: {
  deps: Partial<PracticeCallDeps>;
  children: ReactNode;
}) {
  return (
    <PracticeCallDepsContext.Provider value={deps}>{children}</PracticeCallDepsContext.Provider>
  );
}

export function usePracticeCallDeps(): PracticeCallDeps {
  const overrides = useContext(PracticeCallDepsContext);
  const client = useLearnClient();
  return useMemo(
    () => ({
      audio: client.callAudio ?? null,
      connect: connectBrowserRealtime,
      ...overrides,
    }),
    [overrides, client],
  );
}
