import { Alert, Badge, Button, Icon } from '@offerpath/ui';
import { useEffect, useRef } from 'react';

import type { RoomCorrection, RoomExchange } from '../../lib/practice-room/api';
import { formatScore } from '../../lib/practice-room/api';
import type { CallState } from '../../lib/practice-room/call';

/** A stream in a `<video>`: the friend's (with sound) or your own preview (muted). */
export function StreamVideo({
  stream,
  muted,
  label,
  mirrored,
  className,
}: {
  stream: MediaStream | null;
  muted: boolean;
  label: string;
  mirrored?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    if (stream) void el.play?.()?.catch?.(() => {});
  }, [stream]);
  return (
    <video
      ref={ref}
      className={['room-video', mirrored ? 'is-mirrored' : '', className ?? ''].join(' ').trim()}
      autoPlay
      playsInline
      muted={muted}
      aria-label={label}
    />
  );
}

/** The other person: their video when it's on, otherwise their initial. */
export function PeerTile({
  name,
  stream,
  video,
  state,
}: {
  name: string | null;
  stream: MediaStream | null;
  video: boolean;
  state: CallState | null;
}) {
  const shown = name ?? 'Your friend';
  return (
    <div className="room-stage" data-video={video ? 'on' : 'off'}>
      {/* Always mounted while connected: it plays the friend's voice too. */}
      <StreamVideo stream={stream} muted={false} label={`${shown}'s video`} />
      {video ? null : (
        <div className="room-avatar" aria-hidden="true">
          {shown.trim().charAt(0).toUpperCase() || '?'}
        </div>
      )}
      <div className="room-stage-label">
        <span className="t-h4">{shown}</span>
        {state ? <CallStateBadge state={state} /> : null}
      </div>
    </div>
  );
}

const STATE_LABEL: Record<
  CallState,
  { text: string; variant: 'neutral' | 'success' | 'warning' | 'error' | 'info' }
> = {
  joining: { text: 'Joining…', variant: 'info' },
  waiting: { text: 'Waiting', variant: 'neutral' },
  connecting: { text: 'Connecting…', variant: 'info' },
  connected: { text: 'Connected', variant: 'success' },
  failed: { text: "Couldn't connect", variant: 'error' },
  ended: { text: 'Ended', variant: 'neutral' },
  replaced: { text: 'Opened elsewhere', variant: 'warning' },
  full: { text: 'Room full', variant: 'warning' },
  reconnecting: { text: 'Reconnecting…', variant: 'warning' },
};

export function CallStateBadge({ state }: { state: CallState }) {
  const s = STATE_LABEL[state];
  return (
    <Badge variant={s.variant} size="sm">
      {s.text}
    </Badge>
  );
}

/** Mute, camera and leave. */
export function CallControls({
  muted,
  cameraOn,
  onMute,
  onCamera,
  onLeave,
  leaveLabel,
  disabled,
}: {
  muted: boolean;
  cameraOn: boolean;
  onMute: () => void;
  onCamera: () => void;
  onLeave: () => void;
  leaveLabel: string;
  disabled?: boolean;
}) {
  return (
    <div className="room-controls" role="toolbar" aria-label="Call controls">
      <Button
        icon={muted ? 'circleSlash' : 'mic'}
        variant={muted ? 'danger' : 'secondary'}
        onClick={onMute}
        disabled={disabled}
        aria-pressed={muted}
      >
        {muted ? 'Unmute' : 'Mute'}
      </Button>
      <Button
        icon={cameraOn ? 'eyeOff' : 'eye'}
        variant="secondary"
        onClick={onCamera}
        disabled={disabled}
        aria-pressed={cameraOn}
      >
        {cameraOn ? 'Camera off' : 'Camera on'}
      </Button>
      <Button icon="x" variant="solid-danger" onClick={onLeave}>
        {leaveLabel}
      </Button>
    </div>
  );
}

/** The score as a coloured badge. */
export function ScoreBadge({ score }: { score: number | null }) {
  if (score === null) return null;
  const variant = score >= 8 ? 'success' : score >= 5 ? 'warning' : 'error';
  return (
    <Badge variant={variant} size="sm">
      {formatScore(score)}
    </Badge>
  );
}

function CorrectionList({ corrections }: { corrections: RoomCorrection[] }) {
  if (corrections.length === 0) return null;
  return (
    <div>
      <div className="t-eyebrow mb1">Line by line</div>
      <ul className="room-corrections">
        {corrections.map((c, i) => (
          <li key={i}>
            <div className="room-quote">“{c.quote}”</div>
            <div className="t-small">{c.problem}</div>
            <div className="room-better">
              <Icon name="check" size={14} /> {c.better}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The grade of one answer: score, feedback, corrections, a stronger answer. */
export function FeedbackBody({ exchange }: { exchange: RoomExchange }) {
  return (
    <div className="col g3">
      {exchange.feedback ? <p className="t-body room-flush">{exchange.feedback}</p> : null}
      {exchange.mistakes.length > 0 ? (
        <Alert status="warning" title="Facts to fix">
          <ul className="room-flush">
            {exchange.mistakes.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </Alert>
      ) : null}
      <CorrectionList corrections={exchange.corrections} />
      {exchange.missed.length > 0 ? (
        <div>
          <div className="t-eyebrow mb1">Missed</div>
          <ul className="room-flush t-small">
            {exchange.missed.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {exchange.improvedAnswer ? (
        <div>
          <div className="t-eyebrow mb1">A stronger answer</div>
          <p className="room-improved room-flush">{exchange.improvedAnswer}</p>
        </div>
      ) : null}
    </div>
  );
}

/** "Shown live" on answers the user gave with hints on screen. */
export function HintShownBadge({ shown }: { shown: boolean }) {
  return shown ? (
    <Badge variant="info" size="sm">
      Hints shown
    </Badge>
  ) : null;
}
