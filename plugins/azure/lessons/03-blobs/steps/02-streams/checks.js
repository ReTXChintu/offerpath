import { createHash } from 'node:crypto';
import { Readable, Writable } from 'node:stream';

const MB = 1024 * 1024;
const CHUNK = 64 * 1024;
const TOTAL = 16 * MB;

export default async function check(ctx, t) {
  const mod = await ctx.load(['saveVideo', 'sendVideo']);
  if (!mod) return;
  const s = await ctx.storage();
  await s.container('videos');

  // A source that knows how far ahead of the storage the function reads.
  const hash = createHash('md5');
  let made = 0;
  let ahead = 0;
  const seen = await ctx.watch(async function save() {
    const sent = () => ctx.sentBytes();
    const before = sent();
    async function* video() {
      for (let i = 0; made < TOTAL; i++) {
        const chunk = Buffer.alloc(CHUNK, i % 251);
        hash.update(chunk);
        made += CHUNK;
        ahead = Math.max(ahead, made - (sent() - before));
        yield chunk;
        if (i % 16 === 0) await ctx.sleep(1);
      }
    }
    await mod.saveVideo(s.blobs, 'trip.mp4', Readable.from(video(), { objectMode: false }));
  });
  if (!ctx.finished(t, seen, 'saveVideo uploads 16 MB')) return;
  const stored = await s.blobs.getContainerClient('videos').getBlobClient('trip.mp4').downloadToBuffer().catch(() => null);
  const md5 = hash.digest('hex');
  t.ok(stored && createHash('md5').update(stored).digest('hex') === md5, 'saveVideo uploads 16 MB', 'The blob is not the same as the stream was.');
  t.ok(ahead <= 5 * MB, 'It never held much more than 4 MB of the video', `At one moment ${(ahead / MB).toFixed(0)} MB had been read from the stream and not yet sent. Memory is the block size times the number of blocks at once.`);

  const broken = Readable.from((async function* half() {
    for (let i = 0; i < 48; i++) yield Buffer.alloc(CHUNK, 1);
    throw new Error('The browser went away');
  })(), { objectMode: false });
  const failed = await ctx.attempt(() => mod.saveVideo(s.blobs, 'half.mp4', broken));
  t.ok(failed.error && !(await s.names('videos')).includes('half.mp4'), 'When the stream breaks, it rejects and leaves no half video', failed.error ? 'There is a half.mp4 now.' : 'It resolved as if all had gone well.');

  const collect = () => {
    const parts = [];
    return { parts, stream: new Writable({ write: (c, _, done) => (parts.push(c), setImmediate(done)) }) };
  };
  const out = collect();
  const sent = await ctx.attempt(() => mod.sendVideo(s.blobs, 'trip.mp4', out.stream));
  if (ctx.finished(t, sent, 'sendVideo writes the whole video and resolves with true')) {
    const got = createHash('md5').update(Buffer.concat(out.parts)).digest('hex');
    const whole = t.ok(sent.value === true && got === md5 && out.stream.writableFinished, 'sendVideo writes the whole video and resolves with true',
      sent.value !== true ? `It resolved with ${ctx.show(sent.value)}.` : 'When it resolved, not everything was written yet. Wait for the end of the stream.');
    if (whole) t.ok(out.parts.length > 1, 'It sends piece by piece', 'The video arrived in one piece of 16 MB: it was in memory as a whole.');
  }
  const none = collect();
  const missing = await ctx.attempt(() => mod.sendVideo(s.blobs, 'nope.mp4', none.stream));
  if (ctx.finished(t, missing, 'A missing video gives false'))
    t.ok(missing.value === false && !none.stream.writableEnded && !none.stream.destroyed, 'A missing video gives false, and the response is untouched (so you can still send a 404)');
}
