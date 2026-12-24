import { createContext, useContext, useMemo, type ReactNode } from 'react';

import type { LearnClient } from '../../lib/api';
import { canListen } from '../../lib/live/mic';
import { connectBrowserRealtime, type RealtimeConnector } from '../../lib/live/realtime';
import type { RoomApi } from '../../lib/practice-room/api';
import type { PeerFactory } from '../../lib/practice-room/call';
import { StreamPcmSource, startLevelMeter, type PcmSource } from '../../lib/practice-room/pcm';
import {
  pollingSignal,
  signalSocketUrl,
  webSocketSignal,
  type SignalConnector,
} from '../../lib/practice-room/signal';

/**
 * The hardware and network behind a practice room: the microphone and
 * camera, the peer connection, the socket to OpenAI, the audio capture and
 * the signalling sockets. The browser's by default; tests swap in fakes.
 */
export interface RoomDeps {
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  createPeer?: PeerFactory;
  realtimeConnect: RealtimeConnector;
  createPcmSource: (stream: MediaStream) => PcmSource;
  /** Opens a signalling WebSocket at a URL. */
  socketSignal: (url: string) => SignalConnector;
  levelMeter: (stream: MediaStream, onLevel: (level: number) => void) => () => void;
  /** Whether this page may use the microphone at all (a secure context). */
  canUseMedia: () => boolean;
  /** Replaces the owner's signalling (tests). */
  ownerSignal?: (roomId: string) => SignalConnector;
}

/**
 * The microphone for a call. Unlike live practice, the browser's echo
 * cancellation is on: the friend's voice plays from the speakers, and it
 * must not leak into the user's own stream (which is transcribed as the
 * user's answers). Headphones are better still.
 */
export const ROOM_MIC: MediaTrackConstraints = {
  channelCount: 1,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

export const ROOM_CAMERA: MediaTrackConstraints = {
  width: { ideal: 960 },
  height: { ideal: 540 },
  frameRate: { ideal: 24 },
};

const DEFAULTS: RoomDeps = {
  getUserMedia: (c) => navigator.mediaDevices.getUserMedia(c),
  realtimeConnect: connectBrowserRealtime,
  createPcmSource: (stream) => new StreamPcmSource(stream),
  socketSignal: (url) => webSocketSignal(url),
  levelMeter: startLevelMeter,
  canUseMedia: () => canListen() && typeof RTCPeerConnection === 'function',
};

const RoomDepsContext = createContext<Partial<RoomDeps> | null>(null);

/** Overrides some of the practice room's dependencies (tests). */
export function RoomDepsProvider({
  deps,
  children,
}: {
  deps: Partial<RoomDeps>;
  children: ReactNode;
}) {
  return <RoomDepsContext.Provider value={deps}>{children}</RoomDepsContext.Provider>;
}

export function useRoomDeps(): RoomDeps {
  const overrides = useContext(RoomDepsContext);
  return useMemo(() => ({ ...DEFAULTS, ...overrides }), [overrides]);
}

/**
 * The owner's signalling: a WebSocket with a one-time ticket when the
 * client knows the API's address (the web app), else the HTTP long poll
 * (the desktop). A socket that can't open falls back to polling.
 */
export function ownerSignal(
  client: LearnClient,
  api: RoomApi,
  roomId: string,
  deps: RoomDeps,
): SignalConnector {
  if (deps.ownerSignal) return deps.ownerSignal(roomId);
  const polling = pollingSignal(api, roomId);
  if (!client.apiOrigin) return polling;
  const origin = client.apiOrigin;
  let useSocket = true;
  return async (handlers) => {
    if (useSocket) {
      try {
        const { ticket, path } = await api.signalTicket(roomId);
        return await deps.socketSignal(signalSocketUrl(origin(), path, ticket))(handlers);
      } catch {
        // A proxy that doesn't pass WebSockets: HTTP works everywhere.
        useSocket = false;
      }
    }
    return polling(handlers);
  };
}
