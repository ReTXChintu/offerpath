import { Alert, Button, Checkbox, Field, Input, Panel } from '@offerpath/ui';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';

import type { ApiRequest } from '../../context';
import { randomId } from '../../lib/browser';
import {
  guestApi,
  roomErrorMessage,
  type GuestJoin,
  type GuestRoomPreview,
} from '../../lib/practice-room/api';
import { RoomCall, type CallSnapshot } from '../../lib/practice-room/call';
import { signalSocketUrl, type SignalConnector } from '../../lib/practice-room/signal';

import { ROOM_CAMERA, ROOM_MIC, useRoomDeps } from './deps';
import { CallControls, PeerTile, StreamVideo } from './parts';
import { micMessage } from './useOwnerRoom';

/** What the friend sees before joining (the practice-room rule: docs/practice-room.md). */
export const GUEST_NOTICE =
  'This is an Offerpath practice room. Your voice is transcribed by AI to help your friend practise.';

const GUEST_ID_KEY = 'offerpath.practiceRoom.guestId';

function guestId(): string {
  try {
    const saved = localStorage.getItem(GUEST_ID_KEY);
    if (saved && /^[\w-]{8,64}$/.test(saved)) return saved;
    const id = randomId()
      .replace(/[^\w-]/g, '')
      .slice(0, 40);
    localStorage.setItem(GUEST_ID_KEY, id);
    return id;
  } catch {
    return randomId()
      .replace(/[^\w-]/g, '')
      .slice(0, 40);
  }
}

/**
 * The friend's page (`/room.html#<token>`): no account and no Offerpath app.
 * A name, the practice-room notice, a microphone test, then a simple call.
 * No hints and no feedback here: those are for the person practising.
 */
export function GuestRoom({
  request,
  apiOrigin,
  token,
}: {
  /** The API, unauthenticated. */
  request: ApiRequest;
  /** Where the signalling socket is (`https://practice.example.com`). */
  apiOrigin: string;
  token: string | null;
}) {
  const deps = useRoomDeps();
  const api = useMemo(() => guestApi(request), [request]);
  const [preview, setPreview] = useState<GuestRoomPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [level, setLevel] = useState(0);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [call, setCall] = useState<CallSnapshot | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [leftByMe, setLeftByMe] = useState(false);
  const callRef = useRef<RoomCall | null>(null);
  const cameraRef = useRef<MediaStreamTrack | null>(null);
  const meterRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!token) return;
    let live = true;
    api.preview(token).then(
      (p) => live && setPreview(p),
      (e: unknown) => live && setLoadError(roomErrorMessage(e)),
    );
    return () => {
      live = false;
    };
  }, [api, token]);

  const stopMeter = () => {
    meterRef.current?.();
    meterRef.current = null;
  };

  // Leaving the page leaves the call and frees the microphone and camera.
  useEffect(
    () => () => {
      stopMeter();
      callRef.current?.leave();
      cameraRef.current?.stop();
    },
    [],
  );
  useEffect(
    () => () => {
      for (const t of stream?.getTracks() ?? []) t.stop();
    },
    [stream],
  );

  const microphone = useCallback(async (): Promise<MediaStream> => {
    if (stream) return stream;
    const s = await deps.getUserMedia({ audio: ROOM_MIC, video: false });
    setStream(s);
    return s;
  }, [deps, stream]);

  const testMic = async () => {
    setError(null);
    try {
      const s = await microphone();
      stopMeter();
      meterRef.current = deps.levelMeter(s, setLevel);
    } catch (e) {
      setError(micMessage(e));
    }
  };

  const join = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !name.trim() || !agreed) return;
    setError(null);
    setLeftByMe(false);
    setJoining(true);
    try {
      const s = await microphone();
      stopMeter();
      const id = guestId();
      let first: GuestJoin | null = await api.join(token, name, id);
      const connect: SignalConnector = async (handlers) => {
        const grant = first ?? (await api.join(token, name, id));
        first = null;
        return deps.socketSignal(signalSocketUrl(apiOrigin, grant.signalPath, grant.ticket))(
          handlers,
        );
      };
      const c = new RoomCall({
        role: 'guest',
        iceServers: first.iceServers,
        localStream: s,
        connectSignal: connect,
        ...(deps.createPeer ? { createPeer: deps.createPeer } : {}),
      });
      callRef.current = c;
      c.subscribe(setCall);
      // Not awaited: it keeps retrying until the server answers, and the call view shows that.
      void c.start();
    } catch (err) {
      setError(micMessage(err));
    } finally {
      setJoining(false);
    }
  };

  const leave = () => {
    setLeftByMe(true);
    callRef.current?.leave();
    cameraRef.current?.stop();
    cameraRef.current = null;
    setCameraOn(false);
  };

  const toggleMute = () => {
    callRef.current?.setMuted(!muted);
    setMuted(!muted);
  };

  const toggleCamera = async () => {
    if (cameraRef.current) {
      cameraRef.current.stop();
      stream?.removeTrack(cameraRef.current);
      cameraRef.current = null;
      await callRef.current?.setVideo(null);
      setCameraOn(false);
      return;
    }
    try {
      const cam = await deps.getUserMedia({ video: ROOM_CAMERA, audio: false });
      const track = cam.getVideoTracks()[0];
      if (!track) return;
      cameraRef.current = track;
      stream?.addTrack(track);
      await callRef.current?.setVideo(track);
      setCameraOn(true);
    } catch {
      setError('The camera could not be turned on. The call goes on with voice only.');
    }
  };

  // -- What to show --------------------------------------------------------------

  if (!token) {
    return (
      <GuestShell>
        <Alert status="error" title="This link isn't complete">
          Ask your friend to send the practice room link again, and open all of it.
        </Alert>
      </GuestShell>
    );
  }
  if (loadError) {
    return (
      <GuestShell>
        <Alert status="error" title="This practice room can't be opened">
          {loadError}
        </Alert>
      </GuestShell>
    );
  }
  if (!preview) {
    return (
      <GuestShell>
        <div className="t-body" role="status">
          Opening the practice room…
        </div>
      </GuestShell>
    );
  }
  if ((preview.state !== 'open' && !call) || (call?.state === 'ended' && !leftByMe)) {
    const ended = preview.state === 'ended' || call?.state === 'ended';
    return (
      <GuestShell>
        <Alert status="warning" title={ended ? 'This room has ended' : 'This link has expired'}>
          {ended
            ? 'The practice is over. Thanks for helping!'
            : `Ask ${preview.hostName} for a new link.`}
        </Alert>
      </GuestShell>
    );
  }

  if (call && call.state !== 'ended') {
    return (
      <GuestShell>
        <div className="room-guest-call">
          <div className="row items-center justify-between wrap g2 mb3">
            <div>
              <div className="t-eyebrow">Practice room</div>
              <h1 className="t-h2 room-flush">{preview.title}</h1>
            </div>
          </div>
          <GuestCallMessage call={call} host={preview.hostName} />
          <div className="room-videos">
            <PeerTile
              name={call.peerName ?? preview.hostName}
              stream={call.remoteStream}
              video={call.remoteVideo}
              state={call.state}
            />
            {cameraOn ? (
              <StreamVideo
                stream={stream}
                muted
                mirrored
                label="Your camera"
                className="room-self"
              />
            ) : null}
          </div>
          <CallControls
            muted={muted}
            cameraOn={cameraOn}
            onMute={toggleMute}
            onCamera={() => void toggleCamera()}
            onLeave={leave}
            leaveLabel="Leave"
          />
          <p className="t-caption mt3">{GUEST_NOTICE}</p>
        </div>
      </GuestShell>
    );
  }

  return (
    <GuestShell>
      {call?.state === 'ended' ? (
        <Alert status="info" className="mb4">
          You left the room. You can join again below while the link works.
        </Alert>
      ) : null}
      <div className="t-eyebrow">Practice room</div>
      <h1 className="t-h2 mb2">{preview.hostName} invited you to practise an interview</h1>
      <p className="t-body mb4">
        You ask the interview questions; {preview.hostName} answers. Talk as you would in a real
        interview. It's a call in your browser: no account and no app needed.
      </p>
      {preview.occupied ? (
        <Alert status="warning" className="mb4">
          Someone else is in this room right now. Only one friend can join at a time.
        </Alert>
      ) : null}
      <form className="room-guest-form" onSubmit={(e) => void join(e)}>
        <div className="col g4">
          <Field label="Your name">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your first name"
              maxLength={60}
              autoComplete="given-name"
              required
            />
          </Field>
          {error ? <Alert status="error">{error}</Alert> : null}
          <div>
            <Button
              type="submit"
              variant="primary"
              icon="arrowRight"
              loading={joining}
              disabled={!name.trim() || !agreed || !deps.canUseMedia()}
            >
              Join
            </Button>
          </div>
        </div>
        <div className="col g4">
          <Panel title="Before you join">
            <p className="t-body room-flush">{GUEST_NOTICE}</p>
            <p className="t-small mt2 room-flush">
              The words are used for {preview.hostName}'s practice feedback only. The call itself
              goes straight between your two browsers.
            </p>
            <div className="mt3">
              <Checkbox checked={agreed} onCheckedChange={setAgreed}>
                I understand
              </Checkbox>
            </div>
          </Panel>
          <Panel title="Test your microphone">
            {deps.canUseMedia() ? (
              <>
                <div className="row items-center g3">
                  <Button icon="mic" onClick={() => void testMic()}>
                    {stream ? 'Test again' : 'Test my microphone'}
                  </Button>
                  <div
                    className="room-meter"
                    role="meter"
                    aria-label="Microphone level"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(level * 100)}
                  >
                    <span style={{ width: `${Math.round(level * 100)}%` }} />
                  </div>
                </div>
                <div className="t-caption mt2">Say something: the bar should move.</div>
              </>
            ) : (
              <Alert status="error">
                This page can't use your microphone. Open the link in Chrome, Edge, Firefox or
                Safari, at its https:// address.
              </Alert>
            )}
          </Panel>
        </div>
      </form>
    </GuestShell>
  );
}

function GuestCallMessage({ call, host }: { call: CallSnapshot; host: string }) {
  if (call.state === 'waiting') {
    return (
      <Alert status="info" className="mb3">
        Waiting for {host} to join the call.
      </Alert>
    );
  }
  if (call.state === 'failed') {
    return (
      <Alert status="error" title="The call couldn't connect" className="mb3">
        {call.error}
      </Alert>
    );
  }
  if (call.state === 'full') {
    return (
      <Alert status="warning" className="mb3">
        Someone else is already in this room. Only one friend can join at a time.
      </Alert>
    );
  }
  if (call.state === 'replaced') {
    return (
      <Alert status="warning" className="mb3">
        You opened this room in another tab. This one has left.
      </Alert>
    );
  }
  if (call.state === 'reconnecting') {
    return (
      <Alert status="warning" className="mb3">
        Reconnecting…{call.error ? ` ${call.error}` : ''}
      </Alert>
    );
  }
  return null;
}

function GuestShell({ children }: { children: ReactNode }) {
  return (
    <main className="room-guest">
      <div className="room-guest-brand t-eyebrow">Offerpath</div>
      {children}
    </main>
  );
}
