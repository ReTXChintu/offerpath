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
  const mod = await ctx.load(['writeJsonLines']);
  if (!mod) return;
  const items = Array.from({ length: 1500 }, (_, i) => ({ id: i, ok: i % 2 === 0 }));
  const { s, state } = slowStream();
  await ctx.timeout(Promise.resolve(mod.writeJsonLines(s, items)), 8000, 'writeJsonLines never resolved. Wait for drain only when write returns false, and end the stream at the end.');
  t.ok(state.finished, 'It resolves only after the stream has finished', 'It resolved before the stream finished. Wait for the finish event after end.');
  t.ok(state.data === items.map((x) => JSON.stringify(x) + '\n').join(''), 'Every item arrives as one JSON line, in order');
  t.ok(state.maxBuffered <= 200, `The buffer stays small (at most ${state.maxBuffered} bytes waiting)`,
    `Up to ${state.maxBuffered} bytes piled up in the buffer (its highWaterMark is 64). When write returns false, wait for drain.`);
}
