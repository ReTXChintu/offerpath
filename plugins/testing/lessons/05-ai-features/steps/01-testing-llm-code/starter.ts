import { describe, it, expect, vi } from 'vitest';
import { extractJobInfo, type LlmClient } from './src/extractJob';

// A fake LLM client. Each test decides what the "model" answers.
function fakeClient() {
  const complete = vi.fn<LlmClient['complete']>();
  return { client: { complete } satisfies LlmClient, complete };
}

const JOB = 'Senior Node.js developer. Skills: Node, TypeScript, Postgres. Fully remote.';

describe('extractJobInfo', () => {
  it('returns the parsed job info from a clean JSON answer', async () => {
    const { client, complete } = fakeClient();
    complete.mockResolvedValueOnce('{"title":"Senior Node.js developer","skills":["Node","TypeScript"],"remote":true}');

    const info = await extractJobInfo(client, JOB);

    expect(info).toEqual({ title: 'Senior Node.js developer', skills: ['node', 'typescript'], remote: true });
  });

  // TODO: it('sends the job text as the user message', ...)
  //         expect(complete).toHaveBeenCalledWith(expect.objectContaining({ messages: [...] }))
  // TODO: it('accepts JSON wrapped in ```json fences', ...)
  // TODO: it('asks again when the first answer is not valid JSON', ...)
  //         two mockResolvedValueOnce(...) calls, then toHaveBeenCalledTimes(2)
  // TODO: it('rejects a reply where skills is not an array', ...)
  // TODO: it('throws after two bad answers', ...)
});
