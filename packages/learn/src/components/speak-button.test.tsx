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
});
