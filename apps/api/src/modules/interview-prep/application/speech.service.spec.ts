import type { AppConfig } from '@offerpath/config';

import type { AiFallbackService } from '../../settings/application/ai-fallback.service.js';

import { SpeechService } from './speech.service.js';

const config = { env: { OPENAI_TRANSCRIBE_MODEL: 'gpt-transcribe' } } as unknown as AppConfig;

function setup(provider: unknown) {
  const fallback = {
    view: async () => ({ configured: provider !== null }),
    available: true,
    providerFor: async () => provider,
  } as unknown as AiFallbackService;
  return new SpeechService(fallback, config);
}

describe('writing down a spoken answer', () => {
  it('uses the key, with the question and tech words as hints', async () => {
    const calls: Record<string, unknown>[] = [];
    const service = setup({
      transcribe: async (req: Record<string, unknown>) => {
        calls.push(req);
        return 'Closures keep the variables of the scope they were made in.';
      },
    });
    const out = await service.transcribe('u1', {
      audioBase64: Buffer.from('audio').toString('base64'),
      mimeType: 'audio/webm;codecs=opus',
      context: 'Describe how closures work in JavaScript.',
    });
    expect(out.text).toBe('Closures keep the variables of the scope they were made in.');
    expect(calls[0]).toMatchObject({
      model: 'gpt-transcribe',
      mimeType: 'audio/webm;codecs=opus',
      language: 'en',
    });
    expect(String(calls[0]!.prompt)).toContain('Describe how closures work');
    expect(String(calls[0]!.prompt)).toContain('GraphQL');
  });

  it('tries a second model when the first fails', async () => {
    const models: string[] = [];
    const service = setup({
      transcribe: async (req: { model: string }) => {
        models.push(req.model);
        if (req.model === 'gpt-transcribe') throw new Error('model not found');
        return 'ok';
      },
    });
    const out = await service.transcribe('u1', { audioBase64: 'YQ==', mimeType: 'audio/webm' });
    expect(out.text).toBe('ok');
    expect(models).toEqual(['gpt-transcribe', 'gpt-4o-mini-transcribe']);
  });

  it('says plainly when no key is saved', async () => {
    const service = setup(null);
    expect(await service.available('u1')).toBe(false);
    await expect(
      service.transcribe('u1', { audioBase64: 'YQ==', mimeType: 'audio/webm' }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ detail: expect.stringContaining('OpenAI key') }),
    });
  });
});
