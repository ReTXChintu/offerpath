const fail = (fields, message = 'failed') => Object.assign(new Error(message), fields);

export default async function check(ctx, t) {
  const mod = await ctx.load(['withRetry']);
  if (!mod) return;
  /** Runs withRetry on a list of outcomes; the last one repeats. Notes when each call came. */
  async function run(outcomes, options = {}) {
    const start = ctx.clock.now();
    const at = [];
    const call = async () => {
      const outcome = outcomes[Math.min(at.length, outcomes.length - 1)];
      at.push(ctx.clock.now() - start);
      if (outcome instanceof Error) throw outcome;
      return outcome;
    };
    const r = await ctx.until(mod.withRetry(call, { attempts: 5, baseMs: 100, capMs: 1000, deadlineMs: 60_000, random: () => 1, ...options }));
    return { ...r, at };
  }
  const down = fail({ code: 'ECONNREFUSED' });
  const busy = fail({ status: 503 });

  const ok = await run([down, busy, 'saved']);
  if (!ctx.finished(t, ok, 'It resolves when the third call works')) return;
  t.equal([ok.value, ok.at.length], ['saved', 3], 'It resolves when the third call works');
  const all = await run([busy], { attempts: 6 });
  t.equal(all.at, [0, 100, 300, 700, 1500, 2500], 'The waits double up to the cap: 100, 200, 400, 800, 1000 ms (with random() = 1)',
    `The calls came at ${all.at.join(', ')} ms; expected 0, 100, 300, 700, 1500, 2500.`);
  t.equal(all.error, busy, 'After the last attempt it rejects with the last error');
  const half = await run([busy], { attempts: 3, random: () => 0.5 });
  t.equal(half.at, [0, 50, 150], 'Jitter: with random() = 0.5 the waits are half as long', `The calls came at ${half.at.join(', ')} ms; expected 0, 50, 150. Multiply the whole backoff by random().`);
  const calls = {};
  for (const status of [400, 404, 409, 500, 429, 502, 504]) calls[status] = (await run([fail({ status })], { attempts: 2 })).at.length;
  t.equal(calls, { 400: 1, 404: 1, 409: 1, 500: 1, 429: 2, 502: 2, 504: 2 }, 'It retries 429, 502 and 504, and not 400, 404, 409 or 500',
    `Calls per status (2 attempts allowed): ${ctx.show(calls)}. An error that will be the same next time is not worth a retry.`);
  const late = await run([busy], { attempts: 10, deadlineMs: 1000 });
  t.equal(late.at, [0, 100, 300, 700], 'With a deadline of 1000 ms it stops after 700 ms: the next wait would end too late',
    `The calls came at ${late.at.join(', ')} ms. The caller stops listening after 1000 ms, so a wait that ends later is wasted.`);
  t.ok(late.error === busy && late.elapsed <= 700, 'It rejects right then, without the useless wait', `It rejected after ${late.elapsed} ms.`);
}
