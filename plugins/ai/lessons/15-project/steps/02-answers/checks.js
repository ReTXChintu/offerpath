export default async function check(ctx, t) {
  const mod = await ctx.load(['handler']);
  if (!mod) return;
  const m = await ctx.model({ latencyMs: 500 });
  const all = ctx.chunks();
  const pick = (...ids) => ids.map((id) => all.find((c) => c.id === id));
  const asha = { id: 'asha', tenantId: 'acme', role: 'customer' };
  const sessions = new Map([['token-asha', asha]]);
  const asked = [];
  let found = pick('refunds#1', 'refunds#0', 'cancel#1');
  const retrieve = async (user, question) => { asked.push([user?.id, question]); if (found instanceof Error) throw found; return found; };
  const web = await ctx.serve((req, res) => mod.handler({ llm: m.llm, retrieve, sessions }, req, res));
  const start = async (body = { question: 'How long does a refund take?' }, token = 'token-asha') =>
    (await ctx.until(ctx.open(`${web.url}/answers`, { method: 'POST', body, headers: token ? { authorization: `Bearer ${token}` } : {} }))).value;
  async function post(...args) {
    const calls = m.requests.length;
    const page = await start(...args);
    if (page) await ctx.until(page.ended);
    const events = page?.events() ?? [];
    let json;
    try { json = JSON.parse(page?.text()); } catch { /* a stream */ }
    return { status: page?.status, page, json, events, text: events.filter((e) => e.event === 'message').map((e) => e.data?.text).join(''), last: events.at(-1), calls: m.requests.length - calls };
  }
  const why = (r) => (web.errors.length ? `Your handler threw: ${web.errors.at(-1)}` : `Status ${r?.status}, the body: ${ctx.show(r?.page?.text())}`);
  const done = (status, ...docs) => ({ event: 'done', data: { status, sources: docs.map((docId) => ({ docId, title: ctx.docs.find((d) => d.id === docId).title })) } });

  m.reply({ text: 'The bank needs 5 to 7 working days [1]. Ask within 30 days [2].', chunkMs: 100 });
  const ok = await post();
  if (ok.status === undefined) return t.fail('It answers a request', why(ok));
  t.equal([ok.status, ok.text], [200, 'The bank needs 5 to 7 working days [1]. Ask within 30 days [2].'], 'The answer is streamed as text pieces', why(ok));
  const times = ok.page.chunks.map((c) => c.at);
  t.ok(times.length > 5 && times.at(-1) - times[0] >= 800 && times[0] <= 800, 'The pieces arrive while the model is writing', `Something arrived at ${ctx.times(times)}.`);
  t.equal(ok.last, done('answered', 'refunds'), 'The last event is `done` with the status and the cited documents, each once', why(ok));
  t.equal([asked[0], m.requests[0]?.text.includes('5 to 7 working days')], [['asha', 'How long does a refund take?'], true], 'Retrieval gets the user of the session, and its chunks reach the model');

  const before = asked.length;
  const strangers = [await post(undefined, null), await post(undefined, 'nope')];
  t.equal(strangers.map((r) => [r.status, typeof r.json?.error, r.calls]), Array(2).fill([401, 'string', 0]), 'No token, or an unknown one: 401 with a JSON error', why(strangers[0]));
  const bad = [];
  for (const body of ['{"question":', {}, { question: 7 }, { question: '   ' }, { question: 'x'.repeat(501) }, 'null']) bad.push((await post(body)).status);
  t.equal([bad, asked.length - before], [Array(6).fill(400), 0], 'Broken JSON, no question, a number, only spaces, 501 characters, null: 400, and no search', `It answered ${bad.join(', ')}.`);

  found = [];
  const nothing = await post();
  t.equal([nothing.status, nothing.text.startsWith('I can’t find that'), nothing.last, nothing.calls], [200, true, done('unknown'), 0], 'Nothing was found: the refusal, `unknown`, and no call to the model', why(nothing));
  found = pick('refunds#1', 'refunds#0', 'cancel#1');
  m.reply({ text: 'NO_ANSWER', chunks: ['NO', '_ANS', 'WER'] });
  const shy = await post();
  t.equal([shy.text.startsWith('I can’t find that') && !shy.page.text().includes('NO'), shy.last], [true, done('unknown')], 'The model says NO_ANSWER in three pieces: the user sees only the refusal', `The user saw ${ctx.show(shy.text)}.`);
  m.reply({ text: 'NOTHING is lost [3].', chunks: ['NO', 'THING', ' is lost [3].'], chunkMs: 1000 });
  const close = await post();
  t.equal([close.text, close.last], ['NOTHING is lost [3].', done('answered', 'cancel')], 'An answer that begins like it ("NOTHING…") arrives completely', why(close));
  t.ok(close.page.chunks[0]?.at < 3000, 'It is held back only until it is clear', `The first piece came after ${close.page.chunks[0]?.at} ms; at 2500 ms the text was "NOTHING".`);
  m.reply('Refunds take 14 days.', 'It takes 2 days [8].');
  const loose = [await post(), await post()];
  t.equal(loose.map((r) => r.last), [done('unsupported'), done('unsupported')], 'No citation, or an invented one: `unsupported`, without sources', why(loose[0]));

  m.reply({ fail: 503, message: 'cluster eu-3 is down' });
  const down = await post();
  found = new Error('connect ECONNREFUSED db-7.internal');
  const noStore = await post();
  t.equal([down.status, typeof down.json?.error, noStore.status, /eu-3|db-7/.test(down.page?.text() + noStore.page?.text())], [503, 'string', 503, false], 'The model or the search fails before the first piece: 503, without internal details', why(down));
  found = pick('refunds#1');
  m.reply({ text: 'The bank needs 5', drop: true });
  const broken = await post();
  t.equal([broken.last, broken.page?.broken], [{ event: 'error', data: { message: 'The answer broke off.' } }, false], 'It fails in the middle: the event `error`, and a proper end', why(broken));
  m.reply({ text: 'one two three four five six seven eight [1].', chunkMs: 1000 });
  const errors = web.errors.length;
  const left = await start();
  await ctx.clock.advance(2000);
  left?.close();
  await ctx.clock.advance(20_000);
  t.ok(m.requests.at(-1).aborted && web.errors.length === errors, 'The browser leaves: the model’s stream is aborted, and nothing crashes', web.errors.length > errors ? why() : 'The model wrote to the end, for nobody.');
}
