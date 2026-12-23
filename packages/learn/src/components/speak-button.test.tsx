import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Providers, renderLearn } from '../__tests__/harness';

import { appendSpoken, SpeakButton } from './SpeakButton';

function Box() {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState('I would');
  return (
    <>
      <textarea
        aria-label="Answer"
        ref={ref}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <SpeakButton target={ref} onText={(t) => setText((d) => appendSpoken(d, t))} />
    </>
  );
}

afterEach(() => {
  delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
});

describe('speaking an answer', () => {
  it('is hidden where there is no way to speak', () => {
    renderLearn(<Box />);
    expect(screen.queryByRole('button', { name: 'Speak' })).not.toBeInTheDocument();
  });

  it('adds what the browser heard to the answer', async () => {
    let instance: { onresult: (e: unknown) => void; onend: () => void } | null = null;
    class FakeRecognition {
      continuous = false;
      interimResults = true;
      lang = '';
      onresult: ((e: unknown) => void) | null = null;
      onerror = null;
      onend: (() => void) | null = null;
      constructor() {
        instance = this as never;
      }
      start() {}
      stop() {
        this.onend?.();
      }
      abort() {}
    }
    (window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition =
      FakeRecognition;
    renderLearn(<Box />);
    fireEvent.click(screen.getByRole('button', { name: 'Speak' }));
    instance!.onresult({
      resultIndex: 0,
      results: [Object.assign([{ transcript: ' use a queue ' }], { isFinal: true })],
    });
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Answer' })).toHaveValue('I would use a queue'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(screen.getByRole('button', { name: 'Speak' })).toBeInTheDocument();
  });

  it('on the desktop, starts Windows voice typing in the answer box', async () => {
    const voiceTyping = vi.fn(async () => undefined);
    const { container } = render(
      <Providers client={{ request: vi.fn() as never, voiceTyping }} surface="desktop">
        <Box />
      </Providers>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Speak' }));
    await waitFor(() => expect(voiceTyping).toHaveBeenCalled());
    expect(document.activeElement).toBe(container.querySelector('textarea'));
    expect(await screen.findByRole('status')).toHaveTextContent('Windows types what you say');
  });

  it('records the answer and writes it down with the key when one is saved', async () => {
    const tracks = [{ stop: vi.fn() }];
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: vi.fn(async () => ({ getTracks: () => tracks })) },
      configurable: true,
    });
    class FakeRecorder {
      static isTypeSupported = () => true;
      state = 'inactive';
      mimeType = 'audio/webm;codecs=opus';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = 'recording';
        this.ondataavailable?.({ data: new Blob(['abc'], { type: 'audio/webm' }) });
      }
      stop() {
        this.state = 'inactive';
        this.onstop?.();
      }
    }
    (window as unknown as { MediaRecorder: unknown }).MediaRecorder = FakeRecorder;
    const request = vi.fn(async (path: string) =>
      path === '/interview-preps/speech'
        ? { available: true }
        : { text: 'use a queue with retries' },
    );
    render(
      <Providers client={{ request: request as never }} surface="desktop">
        <Box />
      </Providers>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Speak' }));
    const stop = await screen.findByRole('button', { name: /Stop · 0:00/ });
    fireEvent.click(stop);
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Answer' })).toHaveValue(
        'I would use a queue with retries',
      ),
    );
    expect(request).toHaveBeenCalledWith(
      '/interview-preps/speech/transcribe',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(tracks[0]!.stop).toHaveBeenCalled();
    delete (window as unknown as { MediaRecorder?: unknown }).MediaRecorder;
    Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true });
  });
});
