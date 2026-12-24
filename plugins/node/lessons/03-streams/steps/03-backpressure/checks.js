import { Writable } from 'node:stream';

function slowStream() {
  const state = { data: '', maxBuffered: 0, finished: false };
  const s = new Writable({
    highWaterMark: 64,
    write(chunk, enc, cb) {
      state.data += chunk.toString();
      setImmediate(cb);
    },
  });
  const write = s.write.bind(s);
  s.write = (...args) => {
    const r = write(...args);
    state.maxBuffered = Math.max(state.maxBuffered, s.writableLength);
    return r;
  };
  s.on('finish', () => { state.finished = true; });
  return { s, state };
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['writeMany']);
  if (!mod) return;
  const { s, state } = slowStream();
  await ctx.timeout(Promise.resolve(mod.writeMany(s, 2000)), 8000, 'writeMany never resolved. Do you wait for drain only when write returns false, and end the stream at the end?');
  t.ok(state.finished, 'It resolves only after the stream has finished', 'writeMany resolved before the stream finished. Wait for the finish event after end.');
  const expected = Array.from({ length: 2000 }, (_, i) => `line ${i}\n`).join('');
  t.ok(state.data === expected, 'All 2000 lines arrive, in order', `Got ${state.data.split('\n').length - 1} lines.`);
  t.ok(state.maxBuffered <= 200, `The buffer stays small (at most ${state.maxBuffered} bytes waiting)`,
    `Up to ${state.maxBuffered} bytes piled up in the stream's buffer (its highWaterMark is 64). When write returns false, wait for drain before writing again.`);
  const small = slowStream();
  await ctx.timeout(Promise.resolve(mod.writeMany(small.s, 0)), 3000, 'writeMany(stream, 0) never resolved.');
  t.ok(small.state.finished && small.state.data === '', 'count 0 just ends the stream');
}
