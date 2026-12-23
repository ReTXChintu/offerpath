import { Button } from '@offerpath/ui';
import { useEffect, useRef, useState, type RefObject } from 'react';

import { useLearnClient } from '../context';
import { useSpeechAvailable, useTranscribe } from '../lib/interview-prep';

import { describeError } from './AiOffline';

/**
 * "Speak": answer out loud instead of typing.
 *
 * Best first: the app records the answer and the server writes it down with
 * the user's own OpenAI key (the same key interview prep falls back to), so
 * it works the same everywhere the microphone is allowed. Without a key it
 * falls back to Windows voice typing (Win+H) on the desktop, or the
 * browser's own speech recognition. Where none of these exist it isn't
 * shown.
 */
export function SpeakButton({
  target,
  onText,
  disabled,
  context,
}: {
  /** The answer box: focused for Windows voice typing. */
  target: RefObject<HTMLTextAreaElement | null>;
  /** Called with what was said, to add to the box. */
  onText: (text: string) => void;
  disabled?: boolean;
  /** What is being answered (the question), so its words come back spelled right. */
  context?: string | null;
}) {
  const client = useLearnClient();
  const recordable = canRecord();
  const speech = useSpeechAvailable(recordable);
  const transcribe = useTranscribe();
  const [listening, setListening] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const Recognition = speechRecognition();
  const useRecorder = recordable && speech.data === true;

  useEffect(
    () => () => {
      recognition.current?.abort();
      if (recorder.current?.state === 'recording') recorder.current.stop();
      if (timer.current) clearInterval(timer.current);
    },
    [],
  );

  if (!useRecorder && !client.voiceTyping && !Recognition) return null;

  const record = async () => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setNote('Allow the microphone for Offerpath to speak your answer.');
      return;
    }
    const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(
      (m) =>
        typeof MediaRecorder.isTypeSupported !== 'function' || MediaRecorder.isTypeSupported(m),
    );
    const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      if (timer.current) clearInterval(timer.current);
      setListening(false);
      const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
      if (blob.size === 0) {
        setNote('Nothing was recorded. Check the microphone and try again.');
        return;
      }
      void toBase64(blob).then((audioBase64) =>
        transcribe.mutate(
          { audioBase64, mimeType: blob.type || 'audio/webm', context: context ?? null },
          {
            onSuccess: ({ text }) => {
              if (text) onText(text);
              else setNote('Nothing was heard. Speak a little closer to the microphone.');
            },
            onError: (error) => setNote(describeError(error)),
          },
        ),
      );
    };
    recorder.current = rec;
    rec.start(1_000);
    setSeconds(0);
    setListening(true);
    setNote('Recording. Speak your answer, then press Stop.');
    timer.current = setInterval(() => {
      setSeconds((s) => {
        // Five minutes is a long answer; stop before the upload gets heavy.
        if (s + 1 >= 300 && rec.state === 'recording') rec.stop();
        return s + 1;
      });
    }, 1_000);
  };

  const start = async () => {
    setNote(null);
    if (useRecorder) {
      await record();
      return;
    }
    const box = target.current;
    if (box) {
      box.focus();
      const end = box.value.length;
      box.setSelectionRange(end, end);
    }
    if (client.voiceTyping) {
      try {
        await client.voiceTyping();
        setNote(
          'Speak now: Windows types what you say. Click the microphone in its bar to stop. (Add an OpenAI key in Settings → AI for Offerpath to write it down itself.)',
        );
      } catch (error) {
        setNote(
          (error as { message?: string } | null)?.message ??
            "Voice typing didn't start. Press Win+H in the answer box.",
        );
      }
      return;
    }
    if (!Recognition) return;
    const r = new Recognition();
    r.continuous = true;
    r.interimResults = false;
    r.lang = navigator.language || 'en-IN';
    r.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result?.isFinal) onText(result[0]?.transcript.trim() ?? '');
      }
    };
    r.onerror = (event) => {
      setNote(
        event.error === 'not-allowed'
          ? 'Allow the microphone for this site to speak your answer.'
          : 'Speech recognition stopped. Try again, or type.',
      );
    };
    r.onend = () => setListening(false);
    recognition.current = r;
    r.start();
    setListening(true);
  };

  const stop = () => {
    if (recorder.current?.state === 'recording') {
      recorder.current.stop();
      setNote(null);
      return;
    }
    recognition.current?.stop();
    setListening(false);
  };

  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <span className="col g1">
      <Button
        size="sm"
        variant={listening ? 'primary' : 'secondary'}
        icon="mic"
        disabled={disabled || transcribe.isPending}
        loading={transcribe.isPending}
        onClick={() => (listening ? stop() : void start())}
        aria-pressed={listening}
      >
        {transcribe.isPending
          ? 'Writing it down…'
          : listening
            ? useRecorder
              ? `Stop · ${clock}`
              : 'Stop'
            : 'Speak'}
      </Button>
      {note ? (
        <span className="t-caption" role="status">
          {note}
        </span>
      ) : null}
    </span>
  );
}

/** Adds a spoken phrase to what was typed, with a space between. */
export function appendSpoken(current: string, spoken: string): string {
  if (!spoken) return current;
  return current.trim() ? `${current.replace(/\s+$/, '')} ${spoken}` : spoken;
}

/** The microphone can be recorded here (a secure context with MediaRecorder). */
function canRecord(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext === true &&
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof window.MediaRecorder === 'function'
  );
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<{ isFinal: boolean } & ArrayLike<{ transcript: string }>>;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

function speechRecognition(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
