export default async function check(ctx, t) {
  const { enqueueInvoice, startInvoiceWorker } = await ctx.load(['enqueueInvoice', 'startInvoiceWorker']);
  const queue = await ctx.queue('invoices');
  const calls = [];
  const answers = new Map();
  const worker = await ctx.call('startInvoiceWorker runs', () => startInvoiceWorker(ctx.connection, async (id) => {
    calls.push(id);
    const status = answers.get(id)?.(calls.filter((c) => c === id).length);
    if (status) throw Object.assign(new Error(`accounting said ${status}`), { status: status === 'reset' ? undefined : status });
  }));
  // Follows a job to its end, starting each new attempt without waiting for the pause.
  const follow = async (id, answer) => {
    answers.set(id, answer);
    await ctx.call('enqueueInvoice runs', () => enqueueInvoice(queue, id));
    const pauses = [];
    for (let round = 0; round < 8; round++) {
      let job;
      const state = await ctx.until(async () => {
        job = (await queue.getJobs(['completed', 'failed', 'delayed'])).find((j) => j?.data.invoiceId === id);
        return job && (await job.getState().then((s) => (['completed', 'failed', 'delayed'].includes(s) ? s : null)));
      }, 3000);
      if (state !== 'delayed') return { state, pauses, tries: calls.filter((c) => c === id).length, reason: job?.failedReason };
      pauses.push(job.delay);
      await job.promote();
      await ctx.until(async () => (await job.getState()) !== 'waiting', 1000);
      await ctx.sleep(15);
    }
    return { state: 'no end', pauses, tries: calls.length };
  };

  const fine = await follow('A1', () => null);
  t.equal([fine.state, fine.tries], ['completed', 1], 'An invoice that is accepted: completed, one attempt');
  const recovers = await follow('B2', (n) => (n < 3 ? 503 : null));
  t.equal([recovers.state, recovers.tries], ['completed', 3], 'Two times 503, then fine: completed at the third attempt',
    recovers.tries === 1 && recovers.state === 'completed' ? 'The job says "completed" after an error: the error never left the handler.' : undefined);
  const never = await follow('C3', () => 500);
  t.equal([never.state, never.tries], ['failed', 4], 'Always 500: failed after 4 attempts');
  t.equal(never.pauses, [1000, 2000, 4000], 'With pauses of 1, 2 and 4 seconds');
  t.equal(never.reason, 'accounting said 500', 'The failed job tells why');
  const wrong = await follow('D4', () => 422);
  t.equal([wrong.state, wrong.tries], ['failed', 1], '422: failed at once, no second attempt');
  t.equal(wrong.reason, 'accounting said 422', 'With the original message');
  t.equal((await follow('E5', (n) => (n === 1 ? 429 : null))).tries, 2, '429, too many requests: worth another try');
  t.equal((await follow('F6', (n) => (n === 1 ? 'reset' : null))).tries, 2, 'A network error without a status, too');
  await worker.close();
}
