export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['runJobs']);
  if (!mod) return;
  const charges = [];
  const failuresLeft = { flaky: 2 };
  const handler = async (p) => {
    await settle(1);
    if (p.card === 'broken') throw new Error('card declined');
    if (failuresLeft[p.card] > 0) {
      failuresLeft[p.card] -= 1;
      throw new Error('provider timeout');
    }
    charges.push(p.order);
  };
  const jobs = [
    { id: 'j1', key: 'order-1', payload: { order: 1, card: 'ok' } },
    { id: 'j2', key: 'order-2', payload: { order: 2, card: 'flaky' } },
    { id: 'j3', key: 'order-1', payload: { order: 1, card: 'ok' } },
    { id: 'j4', key: 'order-3', payload: { order: 3, card: 'broken' } },
    { id: 'j5', key: 'order-2', payload: { order: 2, card: 'ok' } },
  ];
  const r = await attemptAsync(() => mod.runJobs(jobs, handler, { maxAttempts: 3 }));
  if (r.error) return t.fail('runJobs runs', `It threw: ${describeError(r.error)}`);
  const out = r.value || {};
  eq(t, charges.filter((c) => c === 1).length, 1, 'Order 1 is charged once, though its job came twice', 'The second job with key order-1 is a redelivery. Skip keys that are already done.');
  eq(t, charges.filter((c) => c === 2).length, 1, 'Order 2 fails twice, then succeeds on the third attempt, and is charged once', charges.includes(2) ? undefined : 'A temporary failure should be retried, up to maxAttempts times.');
  eq(t, out.done, ['order-1', 'order-2'], 'done lists each key once, in order');
  const dl = out.deadLetter || [];
  eq(t, dl.map((d) => [d.id, d.key, d.attempts]), [['j4', 'order-3', 3]], 'The always-failing job goes to the dead-letter list after 3 attempts', dl.some((d) => d.key === 'order-2') ? 'Order 2 only failed for a while: retry it before giving up.' : undefined);
  eq(t, dl[0] && dl[0].error, 'card declined', 'The dead-letter entry keeps the last error message');

  let calls = 0;
  const always = async () => { calls += 1; throw new Error('down'); };
  await mod.runJobs([{ id: 'x', key: 'k', payload: {} }], always, { maxAttempts: 5 });
  eq(t, calls, 5, 'maxAttempts is used (5 tries)');
}
