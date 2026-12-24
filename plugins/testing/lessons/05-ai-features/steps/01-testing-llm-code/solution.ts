import { describe, it, expect, vi } from 'vitest';
import { extractJobInfo, type LlmClient } from './src/extractJob';

function fakeClient() {
  const complete = vi.fn<LlmClient['complete']>();
  return { client: { complete } satisfies LlmClient, complete };
}

const JOB = 'Senior Node.js developer. Skills: Node, TypeScript, Postgres. Fully remote.';
const GOOD = '{"title":"Senior Node.js developer","skills":["Node","TypeScript","node"],"remote":true}';

describe('extractJobInfo', () => {
  it('returns the parsed and normalised job info', async () => {
    const { client, complete } = fakeClient();
    complete.mockResolvedValueOnce(GOOD);

    const info = await extractJobInfo(client, JOB);

    expect(info).toEqual({ title: 'Senior Node.js developer', skills: ['node', 'typescript'], remote: true });
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('sends the job text as the user message and asks for JSON', async () => {
    const { client, complete } = fakeClient();
    complete.mockResolvedValueOnce(GOOD);

    await extractJobInfo(client, JOB);

    expect(complete).toHaveBeenCalledWith(
      expect.objectContaining({
        system: expect.stringContaining('JSON'),
        messages: [{ role: 'user', content: JOB }],
      }),
    );
  });

  it('accepts JSON wrapped in ```json fences', async () => {
    const { client, complete } = fakeClient();
    complete.mockResolvedValueOnce('```json\n' + GOOD + '\n```');

    const info = await extractJobInfo(client, JOB);

    expect(info.title).toBe('Senior Node.js developer');
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('asks again when the first answer is not valid JSON', async () => {
    const { client, complete } = fakeClient();
    complete.mockResolvedValueOnce('Sure! Here is the job: Senior Node.js developer').mockResolvedValueOnce(GOOD);

    const info = await extractJobInfo(client, JOB);

    expect(info.remote).toBe(true);
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it('rejects a reply where skills is not an array (and retries)', async () => {
    const { client, complete } = fakeClient();
    complete
      .mockResolvedValueOnce('{"title":"Dev","skills":"Node, React","remote":false}')
      .mockResolvedValueOnce('{"title":"Dev","skills":["React"],"remote":false}');

    const info = await extractJobInfo(client, JOB);

    expect(info.skills).toEqual(['react']);
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it('throws after two bad answers', async () => {
    const { client, complete } = fakeClient();
    complete.mockResolvedValue('not json');

    await expect(extractJobInfo(client, JOB)).rejects.toThrow('Model returned invalid JSON twice');
    expect(complete).toHaveBeenCalledTimes(2);
  });
});
