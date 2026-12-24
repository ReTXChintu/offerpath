import { Alert, Badge, Button, Icon, PageHeader, Panel, Switch } from '@offerpath/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { Spinner } from '../../components/ui';
import { learnPaths, LearnLink, useSurface } from '../../context';
import { copyText } from '../../lib/browser';
import {
  roomErrorMessage,
  roomKeys,
  useRoom,
  useRoomApi,
  type RoomView,
} from '../../lib/practice-room/api';
import type { RoomCard } from '../../lib/practice-room/session';

import { useRoomDeps } from './deps';
import {
  CallControls,
  CallStateBadge,
  FeedbackBody,
  PeerTile,
  ScoreBadge,
  StreamVideo,
} from './parts';
import { RoomReview } from './RoomReview';
import { recallLink, rememberLink } from './links';
import { useOwnerRoom } from './useOwnerRoom';

/**
 * One practice room, the owner's side: the link to send, then the call with
 * captions per side, live hints while answering, and feedback after each
 * answer. Once the room ends, the review.
 */
export function PracticeRoomPage({ roomId }: { roomId: string }) {
  const room = useRoom(roomId);

  if (room.isLoading) return <Spinner label="Opening the room" />;
  if (room.error || !room.data) {
    return (
      <Alert
        status="error"
        title="The room didn't open"
        actions={
          <Button size="sm" onClick={() => void room.refetch()}>
            Try again
          </Button>
        }
      >
        {roomErrorMessage(room.error)}
      </Alert>
    );
  }
  if (room.data.status === 'ENDED') return <RoomReview room={room.data} />;
  return <OpenRoom room={room.data} />;
}

function OpenRoom({ room }: { room: RoomView }) {
  const deps = useRoomDeps();
  const surface = useSurface();
  const api = useRoomApi();
  const qc = useQueryClient();
  const owner = useOwnerRoom(room);
  const [hints, setHints] = useState(room.hintsEnabled);
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);

  const canUseMedia = deps.canUseMedia();

  const changeHints = (on: boolean) => {
    setHints(on);
    owner.setHints(on);
    void api.update(room.id, { hintsEnabled: on }).catch(() => {});
  };

  const endRoom = async () => {
    setEnding(true);
    setEndError(null);
    try {
      await owner.leave();
      const ended = await api.end(room.id);
      qc.setQueryData(roomKeys.room(room.id), ended);
      void qc.invalidateQueries({ queryKey: roomKeys.list });
    } catch (e) {
      setEndError(roomErrorMessage(e));
    } finally {
      setEnding(false);
    }
  };

  const call = owner.call;
  const connected = call?.state === 'connected';
  const guestHere = connected || call?.state === 'connecting';

  return (
    <div>
      <PageHeader
        eyebrow="Practice room"
        title={room.title}
        subtitle="Your friend asks the questions; you answer. Offerpath writes down both sides, shows key points while you answer, and gives feedback after each answer."
        actions={
          <Button variant="danger" icon="stop" loading={ending} onClick={() => void endRoom()}>
            End room
          </Button>
        }
      />
      {endError ? (
        <Alert status="error" className="mb4">
          {endError}
        </Alert>
      ) : null}
      {canUseMedia ? null : (
        <Alert status="warning" title="This page can't use your microphone" className="mb4">
          {surface === 'web'
            ? 'Browsers only allow the microphone on an HTTPS address. Open the room in the Offerpath desktop app, or open the web app at its HTTPS address.'
            : "This window can't use the microphone. Check Windows Settings → Privacy & security → Microphone."}
        </Alert>
      )}
      <div className="room-layout">
        <div className="col g4">
          {owner.joined ? (
            <Panel title="Call" action={call ? <CallStateBadge state={call.state} /> : undefined}>
              <CallMessage owner={owner} />
              <div className="room-videos">
                <PeerTile
                  name={call?.peerName ?? room.guest.name}
                  stream={call?.remoteStream ?? null}
                  video={!!call?.remoteVideo}
                  state={call?.state ?? null}
                />
                {owner.cameraOn ? (
                  <StreamVideo
                    stream={owner.localStream}
                    muted
                    mirrored
                    label="Your camera"
                    className="room-self"
                  />
                ) : null}
              </div>
              <CallControls
                muted={owner.muted}
                cameraOn={owner.cameraOn}
                onMute={owner.toggleMute}
                onCamera={() => void owner.toggleCamera()}
                onLeave={() => void owner.leave()}
                leaveLabel="Leave call"
              />
              {owner.error ? (
                <Alert status="error" className="mt3">
                  {owner.error}
                </Alert>
              ) : null}
            </Panel>
          ) : (
            <Panel title="Join the call">
              <p className="t-body room-flush">
                Send your friend the link, then join. Headphones help: your friend's voice won't
                leak into your microphone.
              </p>
              {owner.error ? (
                <Alert status="error" className="mt3">
                  {owner.error}
                </Alert>
              ) : null}
              <div className="mt3">
                <Button
                  variant="primary"
                  icon="mic"
                  loading={owner.joining}
                  disabled={!canUseMedia}
                  onClick={() => void owner.join()}
                >
                  Join the call
                </Button>
              </div>
            </Panel>
          )}
          <LinkPanel room={room} />
          <Panel title="Captions">
            <Captions owner={owner} guestName={call?.peerName ?? room.guest.name} />
            {owner.captionsError ? (
              <Alert status="warning" className="mt3">
                Captions stopped: {owner.captionsError}
              </Alert>
            ) : null}
          </Panel>
        </div>
        <div className="col g4">
          <Panel
            title="Questions"
            action={
              <Switch checked={hints} onCheckedChange={changeHints} aria-label="Show live hints">
                Live hints
              </Switch>
            }
          >
            {hints ? null : (
              <div className="t-small mb3">
                Practising without hints: you still get feedback after each answer.
              </div>
            )}
            {hints && owner.joined && !guestHere ? (
              <div className="t-small mb3">
                Live hints appear only while your friend is in the room.
              </div>
            ) : null}
            <Cards
              cards={owner.session?.cards ?? []}
              answering={owner.session?.answering ?? false}
              onDone={owner.doneAnswering}
            />
          </Panel>
        </div>
      </div>
    </div>
  );
}

function CallMessage({ owner }: { owner: ReturnType<typeof useOwnerRoom> }) {
  const call = owner.call;
  if (!call) return null;
  if (call.state === 'waiting') {
    return (
      <Alert status="info" className="mb3">
        Waiting for your friend to open the link and join.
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
  if (call.state === 'replaced') {
    return (
      <Alert status="warning" className="mb3">
        This room is open in another window or on another device now.
      </Alert>
    );
  }
  if (call.state === 'reconnecting') {
    return (
      <Alert status="warning" className="mb3">
        Reconnecting to the Offerpath server…{call.error ? ` ${call.error}` : ''}
      </Alert>
    );
  }
  return null;
}

/** The link to send, with copy and "new link". */
function LinkPanel({ room }: { room: RoomView }) {
  const api = useRoomApi();
  const [link, setLink] = useState<string | null>(() => recallLink(room.id));
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2_000);
    return () => clearTimeout(t);
  }, [copied]);

  const fresh = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await api.newLink(room.id);
      rememberLink(room.id, next.link);
      setLink(next.link);
    } catch (e) {
      setError(roomErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const expired = room.link.state !== 'open';

  return (
    <Panel title="Link for your friend">
      {link && !expired ? (
        <>
          <div className="room-link" aria-label="Join link">
            {link}
          </div>
          <div className="row g2 mt2 wrap">
            <Button
              size="sm"
              icon={copied ? 'check' : 'copy'}
              onClick={() => void copyText(link).then((ok) => setCopied(ok))}
            >
              {copied ? 'Copied' : 'Copy link'}
            </Button>
            <Button size="sm" icon="refresh" loading={busy} onClick={() => void fresh()}>
              New link
            </Button>
          </div>
          <div className="t-caption mt2">
            Works for 3 hours, for one friend at a time. They don't need an account. A new link
            stops the old one.
          </div>
        </>
      ) : (
        <>
          <div className="t-small mb2">
            {expired
              ? 'The link has expired. Make a new one to invite your friend.'
              : "This window doesn't have the link any more. Make a new one; the old one stops working."}
          </div>
          <Button size="sm" icon="link" loading={busy} onClick={() => void fresh()}>
            New link
          </Button>
        </>
      )}
      {room.turn ? null : (
        <div className="t-caption mt2">
          No TURN relay is set up on this server, so calls between some networks (offices, mobile
          data) may not connect.
        </div>
      )}
      {error ? (
        <Alert status="error" className="mt2">
          {error}
        </Alert>
      ) : null}
    </Panel>
  );
}

function Captions({
  owner,
  guestName,
}: {
  owner: ReturnType<typeof useOwnerRoom>;
  guestName: string | null;
}) {
  const s = owner.session;
  if (!s) {
    return <div className="t-small">Captions start when your friend joins the call.</div>;
  }
  return (
    <div className="live-captions" aria-live="polite">
      <div className="live-caption">
        <span className="t-caption">{guestName ?? 'Friend'}</span>
        <span className="live-caption-text">
          {s.speaking.guest ? '…' : ''}
          {s.captions.guest || '—'}
        </span>
      </div>
      <div className="live-caption">
        <span className="t-caption">You</span>
        <span className="live-caption-text">
          {s.speaking.owner ? '…' : ''}
          {s.captions.owner || '—'}
        </span>
      </div>
    </div>
  );
}

function Cards({
  cards,
  answering,
  onDone,
}: {
  cards: RoomCard[];
  answering: boolean;
  onDone: () => void;
}) {
  if (cards.length === 0) {
    return (
      <div className="t-small">
        Each question your friend asks shows up here, with key points while you answer and feedback
        after.
      </div>
    );
  }
  const newestFirst = [...cards].reverse();
  return (
    <ol className="room-cards" aria-label="Questions">
      {newestFirst.map((card, i) => (
        <li key={card.id}>
          <QuestionCard
            card={card}
            current={i === 0}
            answering={answering && i === 0}
            onDone={onDone}
          />
        </li>
      ))}
    </ol>
  );
}

function QuestionCard({
  card,
  current,
  answering,
  onDone,
}: {
  card: RoomCard;
  current: boolean;
  answering: boolean;
  onDone: () => void;
}) {
  const fb = card.feedback;
  return (
    <article className={`room-card${current ? ' is-current' : ''}`}>
      <div className="row items-center g2 justify-between">
        <div className="t-h4">{card.question || 'Listening…'}</div>
        {fb.status === 'ready' ? <ScoreBadge score={fb.exchange.score} /> : null}
      </div>
      {card.hints.status === 'loading' ? (
        <div className="t-caption mt2">Finding the key points…</div>
      ) : null}
      {card.hints.status === 'ready' && fb.status !== 'ready' ? (
        <div className="room-hints mt2" aria-label="Key points">
          <div className="row items-center g2 mb1">
            <Icon name="sparkles" size={14} />
            <span className="t-eyebrow">Key points</span>
            {card.hints.topic ? (
              <Badge size="sm" variant="neutral">
                {card.hints.topic}
              </Badge>
            ) : null}
          </div>
          <ul className="room-flush">
            {card.hints.keyPoints.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {card.hints.status === 'error' ? (
        <div className="t-caption mt2 text-error">{card.hints.message}</div>
      ) : null}
      {card.answer ? (
        <div className="mt2">
          <div className="t-eyebrow mb1">Your answer</div>
          <p className="t-small room-flush">{card.answer}</p>
        </div>
      ) : null}
      {answering ? (
        <div className="mt2">
          <Button size="sm" icon="check" onClick={onDone}>
            Done answering
          </Button>
        </div>
      ) : null}
      {fb.status === 'grading' ? <div className="t-caption mt2">Grading your answer…</div> : null}
      {fb.status === 'error' ? <div className="t-caption mt2 text-error">{fb.message}</div> : null}
      {fb.status === 'ready' ? (
        <div className="mt3">
          <FeedbackBody exchange={fb.exchange} />
        </div>
      ) : null}
    </article>
  );
}

/** Back to the list. */
export function RoomsLink() {
  return (
    <LearnLink to={learnPaths.practiceRooms} className="t-small">
      ← All practice rooms
    </LearnLink>
  );
}
