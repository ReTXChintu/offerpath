// The first worker: a process of its own, so that only its own loop is blocked.
const firstWorker = `
import { Worker } from 'bullmq';
import { resizeAlbum } from './main.mjs';
const connection = JSON.parse(process.env.REDIS);
const resize = (image) => {
  const end = performance.now() + 50;
  while (performance.now() < end);
  process.send({ type: 'image', image });
};
const worker = new Worker('albums', (job) => {
  process.send({ type: 'started' });
  return resizeAlbum(job, resize);
}, { connection, lockDuration: 300, stalledInterval: 5000, skipStalledCheck: true });
worker.on('error', () => {});
process.on('unhandledRejection', () => {});
worker.on('completed', () => process.send({ type: 'completed' }));
worker.on('ready', () => process.send({ type: 'ready' }));
`;

export default async function check(ctx, t) {
  const { resizeAlbum } = await ctx.load(['resizeAlbum']);
  const { Worker } = await import('bullmq');
  const queue = await ctx.queue('albums');

  const few = [];
  const n = await ctx.call('resizeAlbum runs', () => resizeAlbum({ data: { images: ['a', 'b', 'c'] }, updateProgress: async () => {} }, (image) => void few.push(image)));
  t.equal([n, few], [3, ['a', 'b', 'c']], 'It makes the images in order and returns how many');

  const first = ctx.process(firstWorker);
  if ((await first.message('ready', 8000))?.type !== 'ready') return t.fail('The worker process starts', first.stderr() || 'It did not start.');
  const images = Array.from({ length: 20 }, (_, i) => `img-${i + 1}`);
  const job = await queue.add('album', { images });
  await first.message('started');

  // The second worker does the same job if it believes that the first one is dead.
  let again = 0;
  const second = new Worker('albums', async () => {
    again++;
    return 0;
  }, { connection: ctx.connection, lockDuration: 300, stalledInterval: 100, maxStalledCount: 5 });
  let stalled = 0;
  second.on('stalled', () => stalled++);
  second.on('error', () => undefined);

  await ctx.until(async () => ['completed', 'failed'].includes(await job.getState()) && first.messages.filter((m) => m.type === 'image').length >= 20, 7000);
  const made = first.messages.filter((m) => m.type === 'image').map((m) => m.image);
  t.equal(stalled, 0, 'The job never counts as stalled', 'The second worker saw a lock that had run out, and took the job for stalled. The first one was only too busy to renew it.');
  t.equal(again, 0, 'No second worker starts the same album', `The album was started ${again + 1} times.`);
  t.equal([made.length, new Set(made).size], [20, 20], 'Each of the 20 images is made once');
  t.equal((await queue.getJob(job.id))?.returnvalue, 20, 'And the job completes with 20');
}
