export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  t.ok(!uses(ctx.source, /\bany\b/), 'No `any`', 'Type get with the schema and Result instead of any.');
  const mod = loadTs(ctx, t, ['createClient', 'object', 'string', 'number']);
  if (!mod) return;
  const { createClient, object, string, number } = mod;
  const me = object({ name: string(), age: number() });
  const calls = [];
  const fetchJson = async (url) => {
    calls.push(url);
    if (url === '/api/me') return { name: 'Asha', age: 30, extra: true };
    if (url === '/api/broken') return { name: 'Asha', age: 'thirty' };
    if (url === '/api/text') throw 'offline';
    throw new Error('Failed to fetch');
  };
  const client = createClient(fetchJson);
  const cases = [
    ['/api/me', { ok: true, value: { name: 'Asha', age: 30 } }, 'Valid data gives { ok: true } with the parsed value'],
    ['/api/broken', { ok: false, error: 'Invalid response: age: Expected a number' }, 'Invalid data gives "Invalid response: …"'],
    ['/api/down', { ok: false, error: 'Network error: Failed to fetch' }, 'A failed fetch gives "Network error: …"'],
    ['/api/text', { ok: false, error: 'Network error: offline' }, 'A fetch that rejects with a string works too'],
  ];
  for (const [url, want, label] of cases) {
    const r = await attemptAsync(() => client.get(url, me));
    if (r.error) t.fail(label, `get rejected with "${r.error.message || r.error}". It should never reject: return { ok: false, error } instead.`);
    else eq(t, r.value, want, label);
  }
  eq(t, calls, ['/api/me', '/api/broken', '/api/down', '/api/text'], 'get calls fetchJson with the url');
  await typeTest(ctx, t, 'The result type comes from the schema', `
declare const __fetch: FetchJson;
async function __test() {
  const __client = createClient(__fetch);
  const __r = await __client.get('/api/me', object({ name: string(), age: number() }));
  if (__r.ok) {
    const __name: string = __r.value.name;
    const __age: number = __r.value.age;
    // @ts-expect-error
    const __bad: string = __r.value.age;
  } else {
    const __e: string = __r.error;
  }
  // @ts-expect-error
  __r.value;
}
`, 'get should return Promise<Result<Infer<S>>> for the schema you pass in.');
}
