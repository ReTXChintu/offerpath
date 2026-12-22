import { Button } from '@offerpath/ui';
import { useEffect, useRef, useState, type RefObject } from 'react';

import { useLearnClient } from '../context';

/**
 * "Speak": answer out loud instead of typing.
 *
 * On the desktop it starts Windows voice typing (Win+H) in the answer box,
 * so Windows types as you talk. In a browser it uses the browser's own
 * speech recognition when there is one, and adds what you said to the box.
 * Where neither exists it isn't shown. No AI is used for it.
 */
export function SpeakButton({
  target,
  onText,
  disabled,
}: {
  /** The answer box: focused for Windows voice typing. */
  target: RefObject<HTMLTextAreaElement | null>;
  /** Browser recognition: called with each finished phrase, to add to the box. */
  onText: (text: string) => void;
  disabled?: boolean;
}) {
  const client = useLearnClient();
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const Recognition = speechRecognition();

  useEffect(() => () => recognition.current?.abort(), []);

  if (!client.voiceTyping && !Recognition) return null;

  const start = async () => {
    setNote(null);
    const box = target.current;
    if (box) {
      box.focus();
      const end = box.value.length;
      box.setSelectionRange(end, end);
    }
    if (client.voiceTyping) {
      try {
        await client.voiceTyping();
        setNote('Speak now: Windows types what you say. Click the microphone in its bar to stop.');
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
    recognition.current?.stop();
    setListening(false);
  };

  return (
    <span className="col g1">
      <Button
        size="sm"
        variant={listening ? 'primary' : 'secondary'}
        icon="mic"
        disabled={disabled}
        onClick={() => (listening ? stop() : void start())}
        aria-pressed={listening}
      >
        {listening ? 'Stop' : 'Speak'}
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
