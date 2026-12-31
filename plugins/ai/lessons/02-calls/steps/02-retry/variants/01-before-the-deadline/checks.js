export default async function check(ctx, t) {
  const mod = await ctx.load(['chatBefore']);
  if (!mod) return;
  async function run(replies, options = {}) {
    const m = await ctx.model({ latencyMs: 0 });
    m.reply(...replies);
    m.brain = () => ({ fail: 503 });
    const start = ctx.clock.now();
    const r = await ctx.until(mod.chatBefore(m.llm, { messages: [{ role: 'user', content: 'Hi' }] }, { deadlineMs: 10_000, waitMs: 3000, ...options }));
    return { ...r, at: m.requests.map((q) => q.at - start), requests: m.requests };
  }
  const ok = await run([{ fail: 503 }, { drop: true }, 'Hello']);
  if (!ctx.finished(t, ok, 'It resolves when the third call works')) return;
  t.equal([ok.value?.text, ok.at], ['Hello', [0, 3000, 6000]], 'It tries again every 3 seconds until an answer comes');
  const down = await run([]);
  t.equal([down.error?.status, down.at, down.elapsed], [503, [0, 3000, 6000, 9000], 9000], 'Always 503: the last attempt is at 9 seconds, and it rejects at once, because the next wait would end too late', `The calls came at ${ctx.times(down.at)} and it rejected after ${down.elapsed} ms.`);
  const slow = await run([{ fail: 503 }, { text: 'late', delayMs: 60_000 }]);
  t.equal([slow.elapsed, slow.requests[1]?.aborted], [10_000, true], 'The second attempt hangs: it is cancelled when the 10 seconds are over, not 10 seconds after it began', `It ended after ${slow.elapsed} ms.`);
  t.ok(slow.error !== undefined && slow.error?.status === undefined, 'Then it rejects with the error of that attempt');
  const limited = await run([{ fail: 429, retryAfter: 4 }, 'Hello']);
  t.equal(limited.at, [0, 4000], 'A 429 that asks for 4 seconds: it waits 4 seconds');
  const tooLong = await run([{ fail: 429, retryAfter: 20 }, 'Hello']);
  t.equal([tooLong.error?.status, tooLong.elapsed], [429, 0], 'A 429 that asks for 20 seconds: it rejects at once');
  const bad = await run([{ fail: 400 }, 'Hello']);
  t.equal([bad.error?.status, bad.at.length], [400, 1], 'A 400 is not repeated');
}
