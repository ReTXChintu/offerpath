import { Alert, Button, Checkbox, Panel } from '@offerpath/ui';
import { useEffect, useRef, useState } from 'react';

import { describeError } from '../../components/AiOffline';
import { learnPaths, LearnLink, useLearnNavigate, type PracticeMinutes } from '../../context';
import { useSpeechAvailable, useStartMockInterview } from '../../lib/interview-prep';
import { DEFAULT_MOCK_OPTIONS, type MockOptions } from '../../lib/voice-interview/types';

import { useVoiceInterviewDeps } from './deps';
import { CAMERA_PRIVACY, VOICE_NEEDS } from './shared';

/** How many questions the interviewer asks for each length (`mock-pacing.ts` on the API). */
export const MINUTES_LINE: Record<PracticeMinutes, string> = {
  5: 'About 5 questions: an introduction, two technical questions and a wrap-up. No coding.',
  15: 'About 10 questions: an introduction, three technical questions, one coding task, a wrap-up.',
  30: 'The full interview: about 20 questions, with follow-ups and coding.',
};

/**
 * The Practice hub's "Offerpath AI": the setup for a voice mock interview
 * on the chosen prep. The interviewer reads the prep's job description and
 * the CV, speaks its questions, and listens for spoken answers; the camera
 * coaches body language on this computer. `minutes` (the hub's "How long?")
 * sets how many questions it asks.
 */
export function VoiceInterviewSetup({
  prepId,
  minutes = null,
}: {
  prepId: string | null;
  minutes?: PracticeMinutes | null;
}) {
  const deps = useVoiceInterviewDeps();
  const media = deps.canUseMedia();
  const speech = useSpeechAvailable(media);
  const [chosen, setOptions] = useState<MockOptions>(DEFAULT_MOCK_OPTIONS);
  const options: MockOptions = { ...chosen, minutes };
  const set = (patch: Partial<MockOptions>) => setOptions((o) => ({ ...o, ...patch }));
  const noKey = speech.data === false;

  return (
    <Panel title="A voice interview with Offerpath AI">
      <div className="col g4">
        <div className="t-body">
          The interviewer speaks each question; you answer out loud with your camera on, like a
          video interview. No feedback until the end, unless you ask for it. Then a full report:
          every question, a stronger answer, and how you came across.
        </div>
        {minutes ? <div className="t-small">{MINUTES_LINE[minutes]}</div> : null}
        <div className="t-caption">{VOICE_NEEDS}</div>

        {!media ? (
          <Alert status="warning" title="This page can't use the microphone">
            A browser allows the microphone and camera only over HTTPS. Use the Offerpath desktop
            app for a voice interview.
          </Alert>
        ) : null}
        {noKey ? (
          <Alert status="warning" title="Add your OpenAI key first">
            Your spoken answers are written down with your OpenAI key.{' '}
            <LearnLink to={learnPaths.aiSettings}>Open Settings → AI</LearnLink>
          </Alert>
        ) : null}

        <div className="voice-options" role="group" aria-label="Interview options">
          <Checkbox checked={options.camera} onCheckedChange={(camera) => set({ camera })}>
            <strong>Camera coaching</strong>
            <span className="t-caption"> · eye contact, posture, fidgeting and smiling</span>
          </Checkbox>
          <Checkbox
            checked={options.feedbackAfterEach}
            onCheckedChange={(feedbackAfterEach) => set({ feedbackAfterEach })}
          >
            <strong>Feedback after each answer</strong>
            <span className="t-caption"> · off feels more like a real interview</span>
          </Checkbox>
          <Checkbox
            checked={options.nudges}
            disabled={!options.camera}
            onCheckedChange={(nudges) => set({ nudges })}
          >
            <strong>Live hints</strong>
            <span className="t-caption">
              {' '}
              · a quiet “Look at the camera” now and then, at most every 30 s
            </span>
          </Checkbox>
          <Checkbox
            checked={options.naturalVoice}
            onCheckedChange={(naturalVoice) => set({ naturalVoice })}
          >
            <strong>Natural voice</strong>
            <span className="t-caption">
              {' '}
              · uses your OpenAI key; otherwise your computer’s own voice
            </span>
          </Checkbox>
          <Checkbox
            checked={options.recording}
            disabled={!options.camera}
            onCheckedChange={(recording) => set({ recording })}
          >
            <strong>Save the recording on this computer</strong>
            <span className="t-caption"> · to watch it back with the report; never uploaded</span>
          </Checkbox>
        </div>

        {options.camera ? <CameraCheck /> : null}
        {options.camera ? (
          <Alert status="info" title="Your video stays here">
            {CAMERA_PRIVACY}
          </Alert>
        ) : null}

        <StartVoiceInterview prepId={prepId} options={options} disabled={!media || noKey} />
      </div>
    </Panel>
  );
}

function StartVoiceInterview({
  prepId,
  options,
  disabled,
}: {
  prepId: string | null;
  options: MockOptions;
  disabled: boolean;
}) {
  const navigate = useLearnNavigate();
  const start = useStartMockInterview(prepId ?? '');
  if (!prepId) {
    return (
      <Alert status="info" title="Pick an interview prep above">
        The interviewer reads its job description and your CV.{' '}
        <LearnLink to={learnPaths.interviewPrepNew}>Prepare for an interview</LearnLink> if you
        don’t have one yet.
      </Alert>
    );
  }
  return (
    <div className="row items-center g3 wrap">
      <Button
        variant="primary"
        icon="mic"
        loading={start.isPending}
        disabled={disabled}
        onClick={() =>
          start.mutate(
            { mode: 'VOICE', options },
            { onSuccess: (view) => navigate(learnPaths.mockInterview(view.id)) },
          )
        }
      >
        Start the voice interview
      </Button>
      <Button
        variant="ghost"
        icon="keyboard"
        disabled={start.isPending}
        onClick={() =>
          start.mutate({}, { onSuccess: (view) => navigate(learnPaths.mockInterview(view.id)) })
        }
      >
        Type instead
      </Button>
      {start.error ? (
        <span className="t-caption text-error" role="alert">
          {describeError(start.error)}
        </span>
      ) : null}
    </div>
  );
}

/** "Check your camera": a preview to sit well in the picture. Nothing is measured or kept. */
function CameraCheck() {
  const deps = useVoiceInterviewDeps();
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (video.current && stream) {
      video.current.srcObject = stream;
      void video.current.play().catch(() => undefined);
    }
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, [stream]);

  if (!deps.canUseMedia()) return null;
  return (
    <div className="col g2">
      {stream ? (
        <div className="voice-video is-check">
          <video ref={video} muted playsInline aria-label="Camera preview" />
        </div>
      ) : null}
      <div className="row items-center g2 wrap">
        <Button
          size="sm"
          icon={stream ? 'eyeOff' : 'eye'}
          onClick={async () => {
            setError(null);
            if (stream) {
              setStream(null);
              return;
            }
            try {
              setStream(await deps.openCamera());
            } catch (e) {
              setError(describeError(e) || 'The camera did not open.');
            }
          }}
        >
          {stream ? 'Close the preview' : 'Check your camera'}
        </Button>
        <span className="t-caption">
          Face the light, eyes about a third of the way down the picture, head and shoulders in.
        </span>
      </div>
      {error ? <div className="t-caption text-error">{error}</div> : null}
    </div>
  );
}
