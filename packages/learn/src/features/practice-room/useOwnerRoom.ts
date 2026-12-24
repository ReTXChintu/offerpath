import { useCallback, useEffect, useRef, useState } from 'react';

import { useLearnClient } from '../../context';
import { roomErrorMessage, useRoomApi, type RoomView } from '../../lib/practice-room/api';
import { RoomCall, type CallSnapshot } from '../../lib/practice-room/call';
import { RoomSession, type SessionSnapshot } from '../../lib/practice-room/session';
import { SideTranscriber } from '../../lib/practice-room/transcriber';

import { ROOM_CAMERA, ROOM_MIC, ownerSignal, useRoomDeps } from './deps';

export interface OwnerRoom {
  joined: boolean;
  joining: boolean;
  call: CallSnapshot | null;
  session: SessionSnapshot | null;
  localStream: MediaStream | null;
  muted: boolean;
  cameraOn: boolean;
  /** Captions can't run (OpenAI refused); the call goes on. */
  captionsError: string | null;
  error: string | null;
  join(): Promise<void>;
  toggleMute(): void;
  toggleCamera(): Promise<void>;
  doneAnswering(): void;
  setHints(on: boolean): void;
  /** Closes the open question or answer and leaves the call. */
  leave(): Promise<void>;
}

/**
 * The owner's side of a room: the call, both transcribers and the session.
 * The friend's audio is transcribed while they're connected; the user's own
 * microphone from the first time the call connects.
 */
export function useOwnerRoom(room: RoomView): OwnerRoom {
  const deps = useRoomDeps();
  const api = useRoomApi();
  const client = useLearnClient();

  const [joined, setJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [call, setCall] = useState<CallSnapshot | null>(null);
  const [session, setSession] = useState<SessionSnapshot | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [captionsError, setCaptionsError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refs = useRef<{
    call: RoomCall | null;
    session: RoomSession | null;
    owner: SideTranscriber | null;
    guest: SideTranscriber | null;
    guestStream: MediaStream | null;
    stream: MediaStream | null;
    camera: MediaStreamTrack | null;
    unsubs: (() => void)[];
  }>({
    call: null,
    session: null,
    owner: null,
    guest: null,
    guestStream: null,
    stream: null,
    camera: null,
    unsubs: [],
  });

  const transcriber = useCallback(
    (side: 'owner' | 'guest', stream: MediaStream, s: RoomSession) =>
      new SideTranscriber({
        getPass: () => api.transcription(room.id, side),
        connect: deps.realtimeConnect,
        source: deps.createPcmSource(stream),
        handlers: {
          onSpeechStarted: () => s.speechStarted(side),
          onPartial: (text) => s.partial(side, text),
          onSegment: (text) => s.segment(side, text),
          onError: (message) => setCaptionsError(message),
          onConnection: (ok) => {
            if (ok) setCaptionsError(null);
          },
        },
      }),
    [api, deps, room.id],
  );

  const onCall = useCallback(
    (snapshot: CallSnapshot) => {
      setCall(snapshot);
      const r = refs.current;
      const s = r.session;
      if (!s) return;
      const present = ['connecting', 'connected'].includes(snapshot.state);
      s.setGuestPresent(present);
      if (snapshot.state !== 'connected' || !snapshot.remoteStream) {
        if (!present && r.guest) {
          void r.guest.stop();
          r.guest = null;
          r.guestStream = null;
        }
        return;
      }
      if (!r.owner && r.stream) {
        r.owner = transcriber('owner', r.stream, s);
        r.owner.start().catch((e: unknown) => setCaptionsError(roomErrorMessage(e)));
      }
      if (r.guestStream !== snapshot.remoteStream) {
        void r.guest?.stop();
        r.guestStream = snapshot.remoteStream;
        r.guest = transcriber('guest', snapshot.remoteStream, s);
        r.guest.start().catch((e: unknown) => setCaptionsError(roomErrorMessage(e)));
      }
    },
    [transcriber],
  );

  const join = useCallback(async () => {
    if (refs.current.call) return;
    setError(null);
    setJoining(true);
    try {
      const stream = await deps.getUserMedia({ audio: ROOM_MIC, video: false });
      const r = refs.current;
      r.stream = stream;
      setLocalStream(stream);
      const s = new RoomSession({
        roomId: room.id,
        api,
        hintsEnabled: room.hintsEnabled,
        guestPresent: false,
      });
      r.session = s;
      r.unsubs.push(s.subscribe(setSession));
      const c = new RoomCall({
        role: 'owner',
        iceServers: room.iceServers,
        localStream: stream,
        connectSignal: ownerSignal(client, api, room.id, deps),
        ...(deps.createPeer ? { createPeer: deps.createPeer } : {}),
      });
      r.call = c;
      r.unsubs.push(c.subscribe(onCall));
      setJoined(true);
      // Not awaited: it keeps retrying until the server answers, and the call view shows that.
      void c.start();
    } catch (e) {
      setError(micMessage(e));
    } finally {
      setJoining(false);
    }
  }, [api, client, deps, onCall, room.hintsEnabled, room.iceServers, room.id]);

  const stopAll = useCallback(async () => {
    const r = refs.current;
    for (const u of r.unsubs) u();
    r.unsubs = [];
    r.call?.leave();
    r.call = null;
    await Promise.allSettled([r.owner?.stop(), r.guest?.stop()]);
    r.owner = null;
    r.guest = null;
    r.guestStream = null;
    for (const t of r.stream?.getTracks() ?? []) t.stop();
    r.camera?.stop();
    r.stream = null;
    r.camera = null;
  }, []);

  const leave = useCallback(async () => {
    const s = refs.current.session;
    await s?.finish();
    await stopAll();
    refs.current.session = null;
    setJoined(false);
  }, [stopAll]);

  // Leaving the page leaves the call.
  useEffect(
    () => () => {
      void refs.current.session?.finish();
      void stopAll();
    },
    [stopAll],
  );

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      refs.current.call?.setMuted(!m);
      return !m;
    });
  }, []);

  const toggleCamera = useCallback(async () => {
    const r = refs.current;
    if (r.camera) {
      r.camera.stop();
      r.stream?.removeTrack(r.camera);
      r.camera = null;
      await r.call?.setVideo(null);
      setCameraOn(false);
      setLocalStream(r.stream ? new MediaStream(r.stream.getTracks()) : null);
      return;
    }
    try {
      const cam = await deps.getUserMedia({ video: ROOM_CAMERA, audio: false });
      const track = cam.getVideoTracks()[0];
      if (!track) return;
      r.camera = track;
      r.stream?.addTrack(track);
      await r.call?.setVideo(track);
      setCameraOn(true);
      setLocalStream(r.stream ? new MediaStream(r.stream.getTracks()) : null);
    } catch (e) {
      setError(cameraMessage(e));
    }
  }, [deps]);

  return {
    joined,
    joining,
    call,
    session,
    localStream,
    muted,
    cameraOn,
    captionsError,
    error,
    join,
    toggleMute,
    toggleCamera,
    doneAnswering: () => refs.current.session?.doneAnswering(),
    setHints: (on) => refs.current.session?.setHintsEnabled(on),
    leave,
  };
}

export function micMessage(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'The microphone was blocked. Allow it for this page (the icon in the address bar, or Windows Settings → Privacy & security → Microphone) and try again.';
  }
  if (name === 'NotFoundError') return 'No microphone was found. Plug one in and try again.';
  if (name === 'NotReadableError') {
    return 'The microphone is busy in another app. Close that app and try again.';
  }
  return roomErrorMessage(e);
}

function cameraMessage(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError')
    return 'The camera was blocked. Allow it for this page to turn it on.';
  if (name === 'NotFoundError') return 'No camera was found. The call goes on with voice only.';
  if (name === 'NotReadableError') return 'The camera is busy in another app.';
  return roomErrorMessage(e);
}
