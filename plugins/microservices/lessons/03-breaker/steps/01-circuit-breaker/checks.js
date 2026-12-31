const error = (fields) => Object.assign(new Error('failed'), fields);

export default async function check(ctx, t) {
  const mod = await ctx.load(['createBreaker']);
  if (!mod) return;
  let calls = 0;
  let next = async () => 'ok';
  const make = () => {
    calls = 0;
    next = async () => 'ok';
    return mod.createBreaker((...args) => (calls++, next(...args)), { maxFailures: 3, coolDownMs: 10_000 });
  };
  const down = async () => Promise.reject(error({ code: 'ECONNREFUSED' }));
  /** 'ok', the error's code or its status. */
  const go = async (ask, ...args) => {
    const r = await ctx.until(ask(...args));
    return r.stuck ? 'never finished' : r.error ? (r.error.code ?? r.error.status ?? r.error.message) : r.value;
  };
  const times = async (ask, n) => {
    const out = [];
    for (let i = 0; i < n; i++) out.push(await go(ask));
    return out;
  };

  let ask = make();
  next = async (a, b) => a + b;
  t.equal(await go(ask, 2, 3), 5, 'Closed: arguments and results pass through');
  next = down;
  t.equal([await times(ask, 5), calls], [['ECONNREFUSED', 'ECONNREFUSED', 'ECONNREFUSED', 'CIRCUIT_OPEN', 'CIRCUIT_OPEN'], 4],
    'After 3 failures in a row it opens: the next calls fail at once, without reaching the service');

  await ctx.clock.advance(10_000);
  let finish;
  next = () => new Promise((resolve) => (finish = resolve));
  calls = 0;
  const trial = ask();
  trial.catch(() => {});
  await ctx.clock.settle();
  const others = [await go(ask), await go(ask)];
  t.equal([calls, others], [1, ['CIRCUIT_OPEN', 'CIRCUIT_OPEN']], 'After the cool-down exactly one trial goes through; the others still fail at once',
    calls === 0 ? 'No call reached the service after the cool-down of 10 seconds, so the breaker can never close again.' : `${calls} calls reached the service and the others got ${ctx.show(others)}. Remember that a trial is running before you wait for it.`);
  finish?.('back');
  await ctx.until(trial.catch(() => {}));
  next = async () => 'ok';
  t.equal(await times(ask, 2), ['ok', 'ok'], 'The trial works: the breaker is closed again');

  ask = make();
  next = down;
  await times(ask, 3);
  await ctx.clock.advance(10_000);
  calls = 0;
  const after = await times(ask, 2);
  await ctx.clock.advance(9_000);
  after.push(await go(ask));
  t.equal([after, calls], [['ECONNREFUSED', 'CIRCUIT_OPEN', 'CIRCUIT_OPEN'], 1], 'The trial fails: open again, for a whole new cool-down');

  ask = make();
  next = down;
  await times(ask, 2);
  next = async () => 'ok';
  await go(ask);
  next = down;
  t.equal(await times(ask, 3), ['ECONNREFUSED', 'ECONNREFUSED', 'ECONNREFUSED'], 'A success resets the count: only failures in a row open it',
    'Two failures, a success and two more failures opened it. Set the count back when a call works.');

  ask = make();
  next = async () => Promise.reject(error({ status: 404 }));
  t.equal(await times(ask, 5), [404, 404, 404, 404, 404], 'A 404 is an answer: it never opens the breaker', 'Five 404s opened the breaker. The service is healthy; the request was wrong.');
}
