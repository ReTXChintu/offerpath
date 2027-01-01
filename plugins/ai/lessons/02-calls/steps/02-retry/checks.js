export default async function check(ctx, t) {
  const mod = await ctx.load(['chatWithRetry']);
  if (!mod) return;
  const request = { messages: [{ role: 'user', content: 'Hi' }] };
  /** Runs it against a model that answers at once with these replies; notes when each call came. */
  async function run(replies, options = {}) {
    const m = await ctx.model({ latencyMs: 0 });
    m.reply(...replies);
    const start = ctx.clock.now();
    const r = await ctx.until(mod.chatWithRetry(m.llm, request, { attempts: 4, timeoutMs: 10_000, baseMs: 1000, random: () => 1, ...options }));
    return { ...r, at: m.requests.map((q) => q.at - start), requests: m.requests };
  }
  const busy = { fail: 503 };

  const ok = await run([busy, busy, 'Hello']);
  if (!ctx.finished(t, ok, 'It resolves when the third call works')) return;
  t.equal([ok.value?.text, ok.at], ['Hello', [0, 1000, 3000]], 'Two times 503, then an answer: the waits are 1000 and 2000 ms (with random() = 1)', `The calls came at ${ctx.times(ok.at)}; expected 0, 1000, 3000.`);
  const jitter = await run([busy, busy, 'Hello'], { random: () => 0.5 });
  t.equal(jitter.at, [0, 500, 1500], 'With random() = 0.5 the waits are half as long', `The calls came at ${ctx.times(jitter.at)}; expected 0, 500, 1500.`);
  const limited = await run([{ fail: 429, retryAfter: 20 }, 'Hello']);
  t.equal(limited.at, [0, 20_000], 'A 429 that asks for 20 seconds: it waits 20 seconds', `The calls came at ${ctx.times(limited.at)}. The server said how long to wait, in retryAfterMs.`);
  const zero = await run([{ fail: 429, retryAfter: 0 }, 'Hello']);
  t.equal(zero.at, [0, 0], 'A 429 that says "0 seconds": it tries again at once');
  const slow = await run([{ text: 'too late', delayMs: 60_000 }, 'Hello']);
  t.equal([slow.value?.text, slow.at], ['Hello', [0, 11_000]], 'A model that hangs: given up after 10 seconds, then tried again', slow.value ? `It answered ${ctx.show(slow.value.text)}; the calls came at ${ctx.times(slow.at)}.` : undefined);
  t.ok(slow.requests[0]?.aborted, 'The slow call is really cancelled', 'The request stayed open in the background. Pass a signal to llm.chat.');
  const dropped = await run([{ drop: true }, 'Hello']);
  t.equal(dropped.value?.text, 'Hello', 'A connection that breaks is tried again');
  const calls = {};
  for (const status of [400, 401, 404, 500, 529]) calls[status] = (await run([{ fail: status }, { fail: status }], { attempts: 2 })).at.length;
  t.equal(calls, { 400: 1, 401: 1, 404: 1, 500: 2, 529: 2 }, 'It repeats a 500 and a 529, but not a 400, 401 or 404', `Calls per status, with 2 attempts allowed: ${ctx.show(calls)}.`);
  const down = await run([busy, busy, busy, busy, 'never']);
  t.equal([down.at.length, down.error?.status], [4, 503], 'After 4 attempts it rejects with the last error');
  t.equal(down.elapsed, 7000, 'It rejects right after the last attempt, without another wait', `It rejected after ${down.elapsed} ms; the 4th call failed at 7000 ms.`);
}
