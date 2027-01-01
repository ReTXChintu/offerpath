export default async function check(ctx, t) {
  const mod = await ctx.load(['handler']);
  if (!mod) return;
  const m = await ctx.model({ latencyMs: 500 });
  const web = await ctx.serve((req, res) => mod.handler({ llm: m.llm }, req, res));
  const visit = async (q = 'How long does a refund take?') => {
    const r = await ctx.until(ctx.open(`${web.url}/answer?q=${encodeURIComponent(q)}`));
    return r.value;
  };
  const why = () => (web.errors.length ? `Your handler threw: ${web.errors[0]}` : undefined);

  m.reply({ text: 'It takes 5 to 7 days.', chunkMs: 200 });
  const page = await visit();
  if (!page) return t.fail('It answers a request', why() ?? 'No answer came back at all.');
  await ctx.until(page.ended);
  const texts = page.events().filter((e) => e.event === 'message').map((e) => e.data?.text);
  t.equal([page.status, /^text\/event-stream/.test(page.headers['content-type'] ?? '')], [200, true], 'It answers 200 with the content type text/event-stream', why());
  t.equal(texts.join(''), 'It takes 5 to 7 days.', 'The pieces together are the answer', why());
  const times = page.chunks.map((c) => c.at);
  t.ok(texts.length > 1 && times.at(-1) - times[0] >= 800, 'The browser gets each piece while the model is still writing', `Something arrived at ${ctx.times(times)}.`);
  t.equal(m.requests[0]?.messages, [{ role: 'user', content: 'How long does a refund take?' }], 'The model gets the question');
  t.equal(page.events().at(-1)?.event, 'done', 'The last event is `done`', `The last event was ${ctx.show(page.events().at(-1))}. Without it, the browser can't tell a finished answer from a broken one.`);

  m.reply({ fail: 503, message: 'upstream cluster eu-3 overloaded' });
  const early = await visit();
  if (early) await ctx.until(early.ended);
  let body;
  try { body = JSON.parse(early?.text()); } catch { body = early?.text(); }
  t.equal([early?.status, body], [503, { error: 'Please try again later.' }], 'The model fails before the first piece: a real 503', 'Once the headers are out, the status is 200 for ever. Send them with the first piece.');

  m.reply({ text: 'It takes 5 to', drop: true, chunkMs: 200 });
  const middle = await visit();
  if (middle) await ctx.until(middle.ended);
  const last = middle?.events().at(-1);
  t.equal([middle?.status, last], [200, { event: 'error', data: { message: 'The answer broke off.' } }], 'It fails in the middle: the last event is `error`, and the response ends', why());
  t.ok(middle && !middle.broken && !middle.events().some((e) => e.event === 'done'), 'The response ends properly, and without `done`');

  m.reply({ text: 'one two three four five six seven eight nine ten', chunkMs: 1000 });
  const before = web.errors.length;
  const left = await visit();
  await ctx.clock.advance(2500);
  const call = m.requests.at(-1);
  left?.close();
  await ctx.clock.advance(1500);
  t.ok(call.aborted && !call.finished, 'The browser goes away after 2 pieces: the model’s stream is aborted', 'The model went on writing for nobody, and you pay for it. Listen for `close` on the response.');
  await ctx.clock.advance(20_000);
  t.equal(web.errors.length - before, 0, 'And nothing crashes because of it', why());
}
