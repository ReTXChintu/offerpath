const Q = 'op-sqs-images';

export async function setup(ctx) {
  await ctx.createQueue(Q);
  for (const [imageId, width] of [['i-1', 300], ['i-2', 0], ['i-3', 120], ['i-4', 800]]) {
    await ctx.send(Q, { imageId, width });
  }
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const left = await ctx.queueCount(Q);
  t.equal(left, 1, 'Only the failed job is still in the queue', `Expected 1 message left (the failed i-2), found ${left}. Delete the jobs that worked, and only those.`);
  const done = ['i-1', 'i-3', 'i-4'].filter((id) => ctx.logs().some((l) => l.includes(`resized ${id}`)));
  t.equal(done.length, 3, 'The three good jobs were resized', 'Log "resized <imageId>" for each job with a positive width.');
  t.ok(ctx.logs().some((l) => l.includes('failed i-2')), 'The bad job was logged as failed', 'Log "failed <imageId>" for the job whose width is not positive.');
  t.equal(run.value, { resized: 3, failed: 1 }, 'It returns { resized: 3, failed: 1 }');
}
