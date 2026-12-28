const Q = 'op-project-payments';
const T = 'op-project-processed';

export async function setup(ctx) {
  await ctx.createQueue(Q);
  await ctx.createTable(T, 'paymentId');
  for (const [paymentId, amount] of [['p-1', 100], ['p-2', 250], ['p-1', 100], ['p-3', 75], ['p-2', 250]]) {
    await ctx.send(Q, { paymentId, amount });
  }
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const items = (await ctx.items(T)) ?? [];
  t.equal(items.length, 3, '3 different payments are recorded', `Expected 3 payments (p-1, p-2, p-3) in ${T}, found ${items.length}. Claim each id with a conditional PutCommand.`);
  const charges = ctx.logs().filter((l) => l.startsWith('charged '));
  t.ok(charges.length === 3 && new Set(charges).size === 3, 'Each payment was charged exactly once', `Expected 3 different "charged" lines, got ${charges.length}: ${charges.join(' | ')}.`);
  const left = await ctx.queueCount(Q);
  t.equal(left, 0, 'The queue is empty: the duplicates were deleted too', `${left} message(s) are still in the queue. Delete the duplicates too, or they come back again and again.`);
  t.equal(run.value, { charged: 3, duplicates: 2 }, 'It returns { charged: 3, duplicates: 2 }');
}
