export default async function check(ctx, t) {
  const mod = await ctx.load(['readText']);
  if (!mod) return;
  const m = await ctx.model({ latencyMs: 0 });
  /** Streams a scripted reply through real HTTP; notes each piece with its time. */
  async function run(reply) {
    m.reply(reply);
    const start = ctx.clock.now();
    const pieces = [];
    const r = await ctx.until(
      (async () => {
        const res = await fetch(`${m.url}/chat/completions`, {
          method: 'POST',
          headers: { authorization: `Bearer ${m.apiKey}` },
          body: JSON.stringify({ model: 'small', stream: true, messages: [{ role: 'user', content: 'Hi' }] }),
        });
        for await (const text of mod.readText(res.body)) pieces.push({ text, at: ctx.clock.now() - start });
      })(),
    );
    return { ...r, pieces, text: pieces.map((p) => p.text).join('') };
  }
  /** Feeds texts as chunks, without a server. */
  async function feed(...chunks) {
    const pieces = [];
    const body = (async function* () {
      for (const c of chunks) yield new TextEncoder().encode(c);
    })();
    const r = await ctx.until((async () => { for await (const text of mod.readText(body)) pieces.push(text); })());
    return { ...r, pieces };
  }

  const plain = await run({ text: 'Your refund takes 5 to 7 days.', chunkMs: 100 });
  if (!ctx.finished(t, plain, 'It reads a simple stream')) return;
  t.equal(plain.text, 'Your refund takes 5 to 7 days.', 'It reads a simple stream');
  t.ok(plain.pieces.length === 7 && plain.pieces.at(-1).at - plain.pieces[0].at >= 500, 'The pieces come one by one, while the model is still writing', `The pieces arrived at ${ctx.times(plain.pieces.map((p) => p.at))}. Yield each piece at once; don't collect them first.`);
  const cut = await run({ text: 'Das kostet 5 € für Größe M. ✓', cutEvery: 5, chunkMs: 1 });
  t.equal(cut.error ? ctx.describe(cut.error) : cut.text, 'Das kostet 5 € für Größe M. ✓', 'The network cuts every 5 bytes, also through an event and through a "€": the text is still right');
  const big = await feed('data: {"choices":[{"delta":{"content":"a"}}]}\n\ndata: {"choices":[{"delta":{"content":"b"}}]}\n\ndata: {"choi', 'ces":[{"delta":{"content":"c"}}]}\n\ndata: [DONE]\n\n');
  t.equal([big.pieces, big.error?.message], [['a', 'b', 'c'], undefined], 'Two and a half events in one chunk: a, b, c');
  const odd = await feed(': keep-alive\n\ndata: {"choices":[{"delta":{"role":"assistant"}}]}\n\ndata: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":9}}\n\ndata: [DONE]\n\n');
  t.equal([odd.pieces, odd.error ? ctx.describe(odd.error) : undefined], [['ok'], undefined], 'A comment, a delta with only a role and an event with no choices are skipped');
  const broken = await run({ text: 'Your refund takes', drop: true });
  t.ok(broken.text === 'Your refund takes' && broken.error !== undefined, 'The connection breaks in the middle: the pieces so far arrive, then it throws', `It gave ${ctx.show(broken.text)} and ${broken.error ? 'threw' : 'ended as if the answer was complete'}.`);
  const short = await feed('data: {"choices":[{"delta":{"content":"half"}}]}\n\n');
  t.equal([short.pieces, short.error?.code], [['half'], 'BROKEN_OFF'], 'The body ends without [DONE]: an error with the code BROKEN_OFF', 'A proxy can close the connection politely in the middle of an answer. Only [DONE] says that it is complete.');
}
