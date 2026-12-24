import { Badge, BulletList, Button, Panel } from '@offerpath/ui';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { MockReport, MockTurnView } from '../../lib/interview-prep';
import { recordingStore, type SavedRecording } from '../../lib/voice-interview/recording-store';
import type {
  AnswerDelivery,
  DeliverySummary,
  Posture,
  TimelinePoint,
} from '../../lib/voice-interview/types';

import { CAMERA_PRIVACY } from './shared';

const POSTURE_LABEL: Record<Posture, string> = {
  UPRIGHT: 'Upright',
  SLOUCHING: 'Slouching',
  LEANING: 'Leaning',
  AWAY: 'Out of the picture',
};

const FRAMING_LABEL: Record<string, string> = {
  GOOD: 'Well framed',
  OFF_CENTRE: 'Off centre',
  TOO_CLOSE: 'Too close',
  TOO_FAR: 'Too far',
  NO_FACE: 'Often out of the picture',
};

const LIGHT_LABEL: Record<string, string> = {
  GOOD: 'Good light',
  DARK: 'Too dark',
  BACKLIT: 'Light behind you',
};

const secs = (ms: number | null | undefined) =>
  ms === null || ms === undefined ? '—' : `${(ms / 1000).toFixed(1)} s`;

/** A measure as a tile: its value, and a word on whether it's fine. */
function Stat({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  tone?: 'success' | 'warning' | 'neutral';
}) {
  return (
    <div className="delivery-stat" role="group" aria-label={label}>
      <div className="t-caption">{label}</div>
      <div className="delivery-stat-value">{value}</div>
      {note ? (
        <Badge size="sm" variant={tone ?? 'neutral'}>
          {note}
        </Badge>
      ) : null}
    </div>
  );
}

function band(v: number | null, good: number, ok: number): 'success' | 'warning' | 'neutral' {
  if (v === null) return 'neutral';
  return v >= good ? 'success' : v >= ok ? 'neutral' : 'warning';
}

/** Every answer's timeline, one after the other: posture by colour, eye contact underneath. */
export function PostureTimeline({
  answers,
}: {
  answers: { label: string; timeline: TimelinePoint[] }[];
}) {
  const total = answers.reduce((s, a) => s + Math.max(1, a.timeline.length), 0);
  if (total === 0 || answers.every((a) => a.timeline.length === 0)) return null;
  return (
    <div className="col g2">
      <div
        className="delivery-timeline"
        role="img"
        aria-label="Posture and eye contact over the interview"
      >
        {answers.map((a, i) => (
          <div
            key={i}
            className="delivery-timeline-answer"
            style={{ flexGrow: Math.max(1, a.timeline.length) }}
            title={a.label}
          >
            <div className="delivery-timeline-row">
              {a.timeline.map((p) => (
                <span key={p.t} className={`posture is-${p.posture.toLowerCase()}`} />
              ))}
            </div>
            <div className="delivery-timeline-row is-eye">
              {a.timeline.map((p) => (
                <span key={p.t} className={p.eye ? 'eye is-on' : 'eye'} />
              ))}
            </div>
            <div className="t-caption truncate">{a.label}</div>
          </div>
        ))}
      </div>
      <div className="row g3 wrap t-caption" aria-hidden>
        {(['UPRIGHT', 'SLOUCHING', 'LEANING', 'AWAY'] as Posture[]).map((p) => (
          <span key={p} className="row items-center g1">
            <span className={`posture is-${p.toLowerCase()} delivery-key`} /> {POSTURE_LABEL[p]}
          </span>
        ))}
        <span className="row items-center g1">
          <span className="eye is-on delivery-key" /> Looking at the camera
        </span>
      </div>
    </div>
  );
}

/**
 * "How you came across": a voice interview's delivery overall (eye
 * contact, posture, smiling, pace, filler words, pauses), the posture
 * timeline, three tips, the grader's note on communication, and the
 * recording when one was kept on this computer.
 */
export function HowYouCameAcross({
  delivery,
  communication,
  turns,
  interviewId,
}: {
  delivery: DeliverySummary | null;
  communication: MockReport['communication'] | null;
  turns: MockTurnView[];
  interviewId: string | null;
}) {
  const answers = useMemo(() => {
    let n = 0;
    return turns
      .filter((t) => t.speaker === 'CANDIDATE' && t.delivery)
      .map((t) => ({ turn: t, label: `Answer ${++n}`, delivery: t.delivery as AnswerDelivery }));
  }, [turns]);
  const cam = delivery?.camera ?? null;

  return (
    <section className="col g4" aria-label="How you came across">
      <h2 className="t-h3">How you came across</h2>
      {!delivery ? (
        <Panel>
          <div className="t-small">Nothing was measured in this interview.</div>
        </Panel>
      ) : (
        <>
          <div className="delivery-stats">
            {cam ? (
              <>
                <Stat
                  label="Eye contact"
                  value={cam.eyeContactPct === null ? '—' : `${cam.eyeContactPct}%`}
                  note={
                    cam.eyeContactPct === null
                      ? undefined
                      : cam.eyeContactPct >= 65
                        ? 'Good'
                        : 'Look at the lens more'
                  }
                  tone={band(cam.eyeContactPct, 65, 50)}
                />
                <Stat
                  label="Sitting upright"
                  value={cam.uprightPct === null ? '—' : `${cam.uprightPct}%`}
                  note={
                    cam.uprightPct === null
                      ? undefined
                      : cam.uprightPct >= 75
                        ? 'Good'
                        : 'Sit up more'
                  }
                  tone={band(cam.uprightPct, 75, 60)}
                />
                <Stat
                  label="Smiling"
                  value={cam.smilePct === null ? '—' : `${cam.smilePct}%`}
                  tone="neutral"
                />
                <Stat
                  label="Restless moments"
                  value={String(cam.fidgetMoments)}
                  note={cam.faceTouches ? `${cam.faceTouches} face touches` : undefined}
                  tone={cam.faceTouches >= 3 ? 'warning' : 'neutral'}
                />
              </>
            ) : null}
            <Stat
              label="Pace"
              value={delivery.wpm === null ? '—' : `${delivery.wpm} wpm`}
              note={
                delivery.wpm === null
                  ? undefined
                  : delivery.wpm > 170
                    ? 'Fast'
                    : delivery.wpm < 105
                      ? 'Slow'
                      : 'Easy to follow'
              }
              tone={
                delivery.wpm !== null && (delivery.wpm > 170 || delivery.wpm < 105)
                  ? 'warning'
                  : 'success'
              }
            />
            <Stat
              label="Filler words"
              value={String(delivery.fillerCount)}
              note={
                delivery.topFillers.length
                  ? delivery.topFillers.map((f) => `"${f.word}" ×${f.count}`).join(', ')
                  : 'None'
              }
              tone={(delivery.fillersPerMinute ?? 0) > 3 ? 'warning' : 'success'}
            />
            <Stat
              label="Pause before answering"
              value={secs(delivery.avgPauseBeforeMs)}
              note={
                delivery.longestPauseBeforeMs
                  ? `longest ${secs(delivery.longestPauseBeforeMs)}`
                  : undefined
              }
              tone={(delivery.avgPauseBeforeMs ?? 0) > 4_000 ? 'warning' : 'neutral'}
            />
            <Stat
              label="Answer length"
              value={delivery.avgAnswerSec === null ? '—' : `${delivery.avgAnswerSec} s`}
              note={`${delivery.answers} answers`}
              tone="neutral"
            />
          </div>

          {cam ? (
            <Panel title="Posture and eye contact, answer by answer">
              <PostureTimeline
                answers={answers.map((a) => ({
                  label: a.label,
                  timeline: a.delivery.camera?.timeline ?? [],
                }))}
              />
              <div className="t-caption mt2">
                {[
                  cam.framing ? FRAMING_LABEL[cam.framing] : null,
                  cam.light ? LIGHT_LABEL[cam.light] : null,
                  `Your face was in the picture ${cam.faceVisiblePct}% of the time.`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </Panel>
          ) : null}

          <div className="delivery-pair">
            <Panel title="Three things to try">
              <ol className="col g2" style={{ margin: 0, paddingLeft: 18 }} aria-label="Tips">
                {delivery.tips.map((tip) => (
                  <li key={tip} className="t-small">
                    {tip}
                  </li>
                ))}
              </ol>
            </Panel>
            {communication ? (
              <Panel title="Communication">
                <BulletList
                  items={[
                    `Clarity: ${communication.clarity}`,
                    `Structure: ${communication.structure}`,
                    `Confidence: ${communication.confidence}`,
                    `Enthusiasm: ${communication.enthusiasm}`,
                  ].filter((l) => !l.endsWith(': '))}
                />
                {communication.note ? <div className="t-body mt3">{communication.note}</div> : null}
              </Panel>
            ) : null}
          </div>
        </>
      )}
      {interviewId ? <RecordingPlayback interviewId={interviewId} answers={answers} /> : null}
      <div className="t-caption">
        {CAMERA_PRIVACY} The camera measures are rough: treat them as hints.
      </div>
    </section>
  );
}

/** One answer's delivery, under its question in the report. */
export function AnswerDeliveryLine({ delivery }: { delivery: AnswerDelivery }) {
  const cam = delivery.camera;
  const fillers = Object.entries(delivery.fillers)
    .sort((a, b) => b[1] - a[1])
    .map(([w, n]) => (n > 1 ? `${w} ×${n}` : w));
  const parts = [
    `${Math.round(delivery.speechMs / 1000)} s`,
    delivery.wpm !== null ? `${delivery.wpm} wpm` : null,
    delivery.fillerCount ? `${delivery.fillerCount} fillers (${fillers.join(', ')})` : 'no fillers',
    delivery.pauseBeforeMs !== null ? `started after ${secs(delivery.pauseBeforeMs)}` : null,
    cam?.eyeContactPct !== null && cam?.eyeContactPct !== undefined
      ? `eye contact ${cam.eyeContactPct}%`
      : null,
    cam?.uprightPct !== null && cam?.uprightPct !== undefined ? `upright ${cam.uprightPct}%` : null,
    cam && cam.fidgetMoments ? `${cam.fidgetMoments} restless moments` : null,
  ].filter(Boolean);
  return (
    <div className="t-caption mt2" aria-label="How this answer came across">
      How it came across: {parts.join(' · ')}
    </div>
  );
}

/** The recording kept on this computer, with a jump to each answer. */
function RecordingPlayback({
  interviewId,
  answers,
}: {
  interviewId: string;
  answers: { label: string; delivery: AnswerDelivery }[];
}) {
  const [saved, setSaved] = useState<SavedRecording | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    let live = true;
    void recordingStore.get(interviewId).then((r) => {
      if (live) setSaved(r);
    });
    return () => {
      live = false;
    };
  }, [interviewId]);

  useEffect(() => {
    if (!saved) return;
    const u = URL.createObjectURL(saved.video);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [saved]);

  if (!saved || !url) return null;
  return (
    <Panel
      title="Your recording"
      action={
        <Button
          size="sm"
          variant="ghost"
          icon="trash"
          onClick={() => void recordingStore.remove(interviewId).then(() => setSaved(null))}
        >
          Delete recording
        </Button>
      }
    >
      <div className="col g3">
        <video
          ref={video}
          className="delivery-video"
          src={url}
          controls
          aria-label="Interview recording"
        />
        <div className="row g2 wrap">
          {answers.map((a) => (
            <Button
              key={a.label}
              size="sm"
              onClick={() => {
                if (video.current) {
                  video.current.currentTime = Math.max(
                    0,
                    (a.delivery.atMs - saved.startedAtMs) / 1000,
                  );
                  void video.current.play();
                }
              }}
            >
              {a.label}
            </Button>
          ))}
        </div>
        <div className="t-caption">Kept on this computer only, never uploaded.</div>
      </div>
    </Panel>
  );
}
