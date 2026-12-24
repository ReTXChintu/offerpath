---
id: ai-features
title: AI features
order: 5
minutes: 8
interviewWeight: 2
topics: [testing, vitest, unit testing]
---

## step testing-llm-code
title: Testing code that calls an LLM
kind: code
lang: typescript
check: lib
minutes: 8

### concept
AI features call an LLM API. In **unit tests** you never call the real model: it is slow, it costs money, it needs an API key, and it gives a **different answer every time**. A test that is sometimes red for no reason is worse than no test.

So what do you test? **Your own code around the model**: the prompt you build, how you parse the answer, how you validate it, and what you do when the answer is bad.

### 1. Wrap the SDK behind your own small interface

```ts
export interface LlmClient {
  complete(req: { system: string; messages: { role: 'user' | 'assistant'; content: string }[]; maxTokens: number }): Promise<string>;
}
```

Production: a 10-line adapter that calls the real SDK. Tests: a fake. Your feature code only knows `LlmClient` (this is dependency injection). Bonus: changing the AI vendor touches one file.

### 2. Fake the model with vi.fn

```ts
const complete = vi.fn<LlmClient['complete']>();
complete
  .mockResolvedValueOnce('Sure! Here is the JSON...')      // 1st call: bad answer
  .mockResolvedValueOnce('{"title":"Dev","skills":[],"remote":true}'); // 2nd call: good

const info = await extractJobInfo({ complete }, jobText);
expect(complete).toHaveBeenCalledTimes(2);                  // it retried once
```

### 3. Assert the prompt **shape**, not every word

Prompts change often. Don't compare the whole prompt string. Check what **must** be there:

```ts
expect(complete).toHaveBeenCalledWith(
  expect.objectContaining({
    system: expect.stringContaining('JSON'),
    messages: [{ role: 'user', content: jobText }],
  }),
);
```

### 4. Test the parsing and validation hard

Models make the same mistakes again and again. Write one test per mistake:

- JSON wrapped in ` ```json ` fences
- extra text before the JSON ("Sure! Here is...")
- wrong types: `"skills": "Node, React"` instead of an array
- missing fields, empty title
- the retry: bad first answer → second call → success; two bad answers → a clear error

(In real projects, a schema library like **zod** does the validation, and the test feeds it bad objects.)

### Unit tests vs evals

| Unit tests (this lesson) | Evals |
|---|---|
| Fake model, fast, run on every commit | Real model, slow, cost money |
| Test **your code**: prompt building, parsing, retries, errors | Test the **model's quality**: is the extracted title right for 50 real job posts? |
| Pass/fail is exact | Scored (e.g. 46/50 correct), compared over time |

You can also save real model answers as **fixtures** ("golden files") and replay them in unit tests – realistic input without calling the API.

### interview
"I put the LLM SDK behind a small interface and inject it, so in unit tests I use a `vi.fn` fake and never call the real API. I test my own code: the prompt shape with `expect.objectContaining` and `stringContaining`, the JSON parsing and validation – fences, wrong types, missing fields – and the retry when the output is bad. Model quality is a separate thing: I check that with an eval set of real examples, not in unit tests."

### task
`extractJobInfo(client, jobText)` asks the model for `{ title, skills, remote }` as JSON. It sends `jobText` as the user message, strips ` ```json ` fences, validates the types, normalises (trimmed title, lowercase unique skills), tries **up to 2 times**, and then throws `'Model returned invalid JSON twice'`.

The first test is written. Add the TODO tests. Four hidden broken versions must be caught: no retry, fences not stripped, no validation of `skills`, and the job text not sent.



### The code under test

`src/extractJob.ts`

```ts
// Our own small interface around the LLM SDK. The app depends on THIS, not on the SDK,
// so tests can pass a fake client.
export interface LlmMessage {
  role: 'user' | 'assistant';
  content: string;
}
export interface LlmRequest {
  system: string;
  messages: LlmMessage[];
  maxTokens: number;
}
export interface LlmClient {
  complete(req: LlmRequest): Promise<string>;
}

export interface JobInfo {
  title: string;
  skills: string[];
  remote: boolean;
}

export const SYSTEM_PROMPT =
  'You extract job details from a job post. Reply with JSON only, no prose: ' +
  '{"title": string, "skills": string[], "remote": boolean}';

const MAX_ATTEMPTS = 2;

export async function extractJobInfo(client: LlmClient, jobText: string): Promise<JobInfo> {
  const req: LlmRequest = {
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: jobText }],
    maxTokens: 500,
  };
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const text = await client.complete(req);
    const info = parseJobInfo(text);
    if (info) return info;
  }
  throw new Error('Model returned invalid JSON twice');
}

// Returns null when the text is not valid JobInfo JSON.
export function parseJobInfo(text: string): JobInfo | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  let data: any;
  try {
    data = JSON.parse(cleaned);
  } catch {
    return null;
  }
  if (!isValid(data)) return null;
  return {
    title: data.title.trim(),
    skills: [...new Set<string>(data.skills.map((s: string) => s.trim().toLowerCase()))],
    remote: data.remote,
  };
}

function isValid(data: any): boolean {
  return (
    typeof data === 'object' &&
    data !== null &&
    typeof data.title === 'string' &&
    data.title.trim() !== '' &&
    Array.isArray(data.skills) &&
    data.skills.every((s: unknown) => typeof s === 'string') &&
    typeof data.remote === 'boolean'
  );
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - Prompt: `expect(complete).toHaveBeenCalledWith(expect.objectContaining({ messages: [{ role: 'user', content: JOB }] }))`.
   - Fences: `complete.mockResolvedValueOnce('```json\n' + GOOD + '\n```')` – must succeed with **one** call.
   - Retry: `.mockResolvedValueOnce('not json').mockResolvedValueOnce(GOOD)` → result ok and `toHaveBeenCalledTimes(2)`.
   - Validation: first answer `'{"title":"Dev","skills":"Node, React","remote":false}'`, second a good one → expect the **second** answer's skills and 2 calls.
   - Give up: `complete.mockResolvedValue('not json')` then `await expect(extractJobInfo(...)).rejects.toThrow('Model returned invalid JSON twice')`.
