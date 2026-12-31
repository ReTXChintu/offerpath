export default async function check(ctx, t) {
  const { addImage, startThumbnailWorker } = await ctx.load(['addImage', 'startThumbnailWorker']);
  const queue = await ctx.queue('thumbnails');

  for (const id of ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7']) await ctx.call('addImage runs', () => addImage(queue, id));
  for (const id of ['u1', 'u2']) await addImage(queue, id, { urgent: true });

  const starts = [];
  let running = 0;
  let most = 0;
  let pause = 80;
  const make = async (imageId) => {
    starts.push({ imageId, at: Date.now() });
    most = Math.max(most, ++running);
    if (pause) await ctx.sleep(pause);
    running--;
  };
  const worker = await ctx.call('startThumbnailWorker runs', () => startThumbnailWorker(ctx.connection, make));
  await ctx.until(() => starts.length >= 9 && running === 0, 4000);
  t.equal([...new Set(starts.map((s) => s.imageId))].length, 9, 'All nine images are made');
  t.equal(starts.slice(0, 2).map((s) => s.imageId).sort(), ['u1', 'u2'], 'The urgent ones start first, although they came last', `The order was ${starts.map((s) => s.imageId).join(', ')}.`);
  t.equal(most, 5, 'Five at a time', `At most ${most} ran side by side.`);
  await worker.close();

  // A fresh queue: how many start in one second?
  await queue.obliterate({ force: true });
  // The limiter counts in fixed windows: begin with a new one.
  await ctx.until(async () => !(await ctx.admin.exists('bull:thumbnails:limiter')), 1500);
  starts.length = 0;
  pause = 0;
  for (let i = 0; i < 28; i++) await addImage(queue, `x${i}`);
  const one = startThumbnailWorker(ctx.connection, make);
  const two = startThumbnailWorker(ctx.connection, make);
  await ctx.until(() => starts.length >= 28, 5000);
  const first = starts[0]?.at ?? 0;
  const early = starts.filter((s) => s.at - first < 900).length;
  t.ok(early <= 20, 'Two workers together start at most 20 per second', `${early} jobs started in the first 0.9 seconds.`);
  t.equal(starts.length, 28, 'The rest comes in the next second, and nothing is lost', `Only ${starts.length} of 28 were made after 5 seconds.`);
  void one.close();
  void two.close();
}
