import { describe, expect, it } from 'vitest';

import type { RealtimeHandlers } from '../live/realtime';

import { FakeVoice } from './fakes';
import { OpenAIVoice, pickVoice, readAloudEvent, sentences, type PcmPlayer } from './voices';

const v = (name: string, lang: string, localService = true) => ({ name, lang, localService });

describe('pickVoice', () => {
  it('prefers a natural English voice', () => {
    const voices = [
      v('Microsoft Hemant - Hindi (India)', 'hi-IN'),
      v('Microsoft David - English (United States)', 'en-US'),
      v('Microsoft Aria Online (Natural) - English (United States)', 'en-US', false),
      v('Google UK English Female', 'en-GB', false),
    ];
    expect(pickVoice(voices)?.name).toContain('Aria Online (Natural)');
  });

  it('prefers a voice on this computer once an online one failed', () => {
    const voices = [
      v('Microsoft David - English (United States)', 'en-US'),
      v('Microsoft Aria Online (Natural) - English (United States)', 'en-US', false),
    ];
    expect(pickVoice(voices, true)?.name).toContain('David');
  });

  it('is null without an English voice', () => {
    expect(pickVoice([v('Microsoft Hemant - Hindi (India)', 'hi-IN')])).toBeNull();
    expect(pickVoice([])).toBeNull();
  });
});

describe('sentences', () => {
  it('splits a turn into sentences, and a very long one at commas', () => {
    expect(sentences('Hi there. How are you? Good!')).toEqual([
      'Hi there.',
      'How are you?',
      'Good!',
    ]);
    const long = `${'word '.repeat(30)}, ${'more '.repeat(30)}`;
    const parts = sentences(long, 200);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 200)).toBe(true);
  });
});

class FakePlayer implements PcmPlayer {
  played = 0;
  stopped = 0;
  play(pcm: Int16Array) {
    this.played += pcm.length;
  }
  drained() {
    return Promise.resolve();
  }
  stop() {
    this.stopped++;
  }
  close() {}
}

describe('OpenAIVoice', () => {
  const pcmBase64 = btoa(String.fromCharCode(1, 0, 2, 0, 3, 0, 4, 0));

  it('reads each line in an out-of-band audio response and plays it', async () => {
    const sent: Record<string, unknown>[] = [];
    let handlers: RealtimeHandlers | null = null;
    const player = new FakePlayer();
    const voice = new OpenAIVoice(
      async () => ({ clientSecret: 'ek_1', url: 'wss://api.openai.com/v1/realtime?model=m' }),
      async (_url, secret, h) => {
        expect(secret).toBe('ek_1');
        handlers = h;
        return {
          send: (data) => {
            const event = JSON.parse(data) as Record<string, unknown>;
            sent.push(event);
            queueMicrotask(() => {
              h.onMessage(
                JSON.stringify({ type: 'response.output_audio.delta', delta: pcmBase64 }),
              );
              h.onMessage(
                JSON.stringify({ type: 'response.done', response: { status: 'completed' } }),
              );
            });
          },
          close: () => undefined,
        };
      },
      new FakeVoice(),
      player,
    );
    await voice.speak('Tell me about yourself.');
    await voice.speak('Why React?');
    expect(handlers).not.toBeNull();
    expect(sent).toEqual([
      readAloudEvent('Tell me about yourself.', 'l1'),
      readAloudEvent('Why React?', 'l2'),
    ]);
    expect(sent[0]).toMatchObject({
      response: { conversation: 'none', output_modalities: ['audio'] },
    });
    expect(player.played).toBe(8);
  });

  it("falls back to the system's voice for good when it fails", async () => {
    const fallback = new FakeVoice();
    const reasons: string[] = [];
    let passes = 0;
    const voice = new OpenAIVoice(
      async () => {
        passes++;
        throw new Error('The natural voice uses your OpenAI key.');
      },
      async () => {
        throw new Error('unreachable');
      },
      fallback,
      new FakePlayer(),
      (r) => reasons.push(r),
    );
    await voice.speak('One.');
    await voice.speak('Two.');
    expect(fallback.said).toEqual(['One.', 'Two.']);
    expect(passes).toBe(1);
    expect(reasons).toEqual(['The natural voice uses your OpenAI key.']);
  });
});
