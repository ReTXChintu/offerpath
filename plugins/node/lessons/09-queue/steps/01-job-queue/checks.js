const settle = (p) => Promise.resolve().then(() => p).then((value) => ({ value }), (error) => ({ error }));

export default async function check(ctx, t) {
  const mod = await ctx.load(['createQueue']);
  if (!mod) return;
  const q = mod.createQueue(2);
  let running = 0;
  let most = 0;
  const started = [];
  const job = (name, ms, fail) => () => {
    started.push(name);
    running += 1;
    most = Math.max(most, running);
    return new Promise((resolve, reject) => setTimeout(() => {
      running -= 1;
      fail ? reject(new Error(fail)) : resolve(name);
    }, ms));
  };
  const begin = Date.now();
  const results = ['a', 'b', 'c', 'd', 'e'].map((n, i) => settle(q.add(job(n, [100, 20, 20, 100, 20][i], n === 'c' ? 'c failed' : null))));
  const all = await ctx.timeout(Promise.all(results), 5000, 'Some jobs never finished. Does a finished job start the next one?');
  t.equal(most, 2, 'Never more than 2 jobs at once', most > 2 ? `${most} jobs ran at the same time. Start a job only while fewer than the limit are running.` : undefined);
  t.equal(started, ['a', 'b', 'c', 'd', 'e'], 'Jobs start in the order they were added');
  t.equal(all.map((r) => r.value ?? r.error?.message), ['a', 'b', 'c failed', 'd', 'e'], "Each add() settles like its own job (c's failure only rejects c)");
  const took = Date.now() - begin;
  t.ok(took < 190, `A new job starts as soon as one finishes (all done in ${took} ms)`, `It took ${took} ms. Start the next job when any job finishes, not when a whole batch is done.`);
  const q2 = mod.createQueue(1);
  let done = 0;
  q2.add(() => new Promise((r) => setTimeout(() => { done += 1; r(); }, 30)));
  q2.add(() => new Promise((r) => setTimeout(() => { done += 1; r(); }, 30)));
  await ctx.timeout(Promise.resolve(q2.onIdle()), 3000, 'onIdle never resolved.');
  t.equal(done, 2, 'onIdle waits until every job is done');
  const empty = await ctx.timeout(Promise.resolve(mod.createQueue(3).onIdle()).then(() => true), 1000, 'onIdle on an empty queue never resolved.').catch(() => false);
  t.ok(empty, 'onIdle on an empty queue resolves at once');
}
