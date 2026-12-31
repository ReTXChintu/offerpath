export default async function check(ctx, t) {
  const mod = await ctx.load(['runSaga']);
  if (!mod) return;
  const order = { id: 'o1', total: 900 };
  /** Runs a saga of three services; `problems` says what goes wrong where. */
  async function run(problems = {}) {
    const log = [];
    const state = { stock: 'free', payment: 'none', delivery: 'none' };
    const undoFailures = { ...problems.undoFailures };
    const step = (name, field, value, undone) => ({
      name,
      run: async (o) => {
        log.push(name);
        if (o !== order) throw new Error('run was called without the order');
        await new Promise((resolve) => setTimeout(resolve, 10));
        // A timeout: the work was done, only the answer is missing.
        if (problems.timeout === name) state[field] = value;
        if (problems.timeout === name || problems.fail === name) throw new Error(`${name} failed`);
        state[field] = value;
      },
      undo: async () => {
        log.push(`undo ${name}`);
        if (undoFailures[name]-- > 0) throw new Error(`undo ${name} failed`);
        state[field] = undone;
      },
    });
    const steps = [step('reserve', 'stock', 'reserved', 'free'), step('charge', 'payment', 'charged', 'none'), step('deliver', 'delivery', 'booked', 'none')];
    const r = await ctx.until(mod.runSaga(steps, order));
    return { ...r, log, state };
  }

  const good = await run();
  if (!ctx.finished(t, good, 'A saga without problems finishes')) return;
  t.equal([good.value, good.log], [{ status: 'completed' }, ['reserve', 'charge', 'deliver']], 'All steps work: completed, and nothing is undone');
  const failed = await run({ fail: 'deliver' });
  t.equal(failed.value, { status: 'cancelled', failedStep: 'deliver', reason: 'deliver failed' }, 'The delivery fails: cancelled, with the step and the reason', failed.error ? `It threw: ${ctx.describe(failed.error)}` : undefined);
  t.equal(failed.log.slice(3).filter((x) => x !== 'undo deliver'), ['undo charge', 'undo reserve'], 'The earlier steps are undone in reverse order: the refund, then the stock');
  const early = await run({ fail: 'reserve' });
  t.ok(!early.log.includes('charge') && !early.log.includes('undo charge'), 'The first step fails: later steps are neither run nor undone', `What happened: ${early.log.join(', ')}.`);
  const timeout = await run({ timeout: 'charge' });
  t.equal(timeout.state, { stock: 'free', payment: 'none', delivery: 'none' }, 'The charge times out, although the card was charged: the money is given back',
    `At the end the state is ${ctx.show(timeout.state)}. A failed step may have worked.`);
  t.equal(timeout.log, ['reserve', 'charge', 'undo charge', 'undo reserve'], 'The failed step is undone first');
  const hard = await run({ fail: 'deliver', undoFailures: { charge: 3 } });
  t.equal([hard.value?.status, hard.state.payment, hard.state.stock], ['cancelled', 'none', 'free'], 'The refund fails three times: it is tried until it works, and then the stock is released',
    hard.error ? `The saga gave up: ${ctx.describe(hard.error)}. The customer has paid for nothing.` : undefined);
  t.equal(hard.elapsed, 3030, 'With 1 second between the tries of an undo');
}
