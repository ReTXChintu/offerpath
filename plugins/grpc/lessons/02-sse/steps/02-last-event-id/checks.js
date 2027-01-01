export default async function check(ctx, t) {
  const mod = await ctx.load(['handler']);
  if (!mod) return;

  /** A log of events, a live channel, and the learner's handler in front of them. */
  async function world({ readMs = 50, oldest = 1, late = false } = {}) {
    const all = [];
    const listeners = new Set();
    const reads = [];
    const store = {
      after: (id) => {
        reads.push(id);
        // The database reads when the query arrives, or only at its end (late).
        const read = () => (id < oldest - 1 ? null : all.filter((e) => e.id > id));
        const rows = read();
        return new Promise((resolve) => setTimeout(() => resolve(late ? read() : rows), readMs));
      },
    };
    const live = {
      subscribe(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    };
    const publish = (text) => {
      const event = { id: all.length + 1, text };
      all.push(event);
      for (const fn of [...listeners]) fn(event);
    };
    const web = await ctx.serve((req, res) => mod.handler({ store, live }, req, res));
    const line = await ctx.line(web.port);
    return { publish, reads, listeners, web, line };
  }
  const list = (es) => es.events.map((e) => `${e.type === 'message' ? '' : `${e.type} `}${e.data}`);

  const w = await world();
  const why = () => (w.web.errors.length ? `Your handler threw: ${w.web.errors[0]}` : undefined);
  w.publish('one');
  const es = ctx.eventSource(w.line.url);
  await ctx.advance(100);
  w.publish('two');
  w.publish('three');
  await ctx.advance(10);
  t.equal(list(es), ['two', 'three'], 'A first visit gets the live events, not the old ones', why());
  t.equal([es.lastEventId, w.reads], ['3', []], 'Each event carries its id, and the store was not asked', `The browser remembers the id ${ctx.show(es.lastEventId)}, and the store was asked ${w.reads.length} time(s).`);

  w.line.cut();
  await ctx.advance(1000);
  w.publish('four');
  w.publish('five');
  await ctx.advance(2100);
  await ctx.advance(200);
  t.equal(list(es).slice(2), ['four', 'five'], 'The connection broke for 3 seconds: both missed events come after it', why());

  w.line.cut();
  await ctx.advance(500);
  w.publish('six');
  // The browser is back after 3 s; while the store is read, two more are published.
  await ctx.advance(2520);
  w.publish('seven');
  await ctx.advance(10);
  w.publish('eight');
  await ctx.advance(200);
  w.publish('nine');
  await ctx.advance(10);
  const seam = list(es).slice(4);
  t.ok(['six', 'seven', 'eight', 'nine'].every((x) => seam.includes(x)), 'Events published while the store is read are not lost', `The browser got ${ctx.show(seam)}. "seven" and "eight" were published after the query had started and before it answered.`);
  t.equal(seam, ['six', 'seven', 'eight', 'nine'], 'They come once each and in order');
  es.close();
  await ctx.advance(10);
  t.equal(w.listeners.size, 0, 'The browser leaves: the subscription ends', `${w.listeners.size} subscription(s) are left.`);

  // A query that is slower than the publish: the event is in the history AND came live.
  const both = await world({ late: true });
  both.publish('one');
  const view = ctx.ask(both.web.url, { headers: { 'last-event-id': '0' } });
  await ctx.advance(20);
  both.publish('two');
  await ctx.advance(200);
  both.publish('three');
  await ctx.advance(10);
  const texts = [...view.text().matchAll(/^data: ?(.*)$/gm)].map((m) => m[1]);
  t.equal(texts, ['one', 'two', 'three'], 'An event that is in the history and also came live is sent once');
  view.close();

  const old = await world({ oldest: 50 });
  for (let i = 1; i <= 60; i++) old.publish(`n${i}`);
  const late = ctx.ask(old.web.url, { headers: { 'last-event-id': '10' } });
  await ctx.advance(100);
  old.publish('n61');
  await ctx.advance(10);
  const blocks = late.text().split('\n\n').filter((b) => /^(data|event|id):/m.test(b));
  t.ok(/^event: ?reset$/m.test(blocks[0] ?? '') && /^data:/m.test(blocks[0] ?? '') && /n61/.test(blocks[1] ?? '') && blocks.length === 2, 'The store can’t reach back that far: `reset`, then live events', old.web.errors[0] ? `Your handler threw: ${old.web.errors[0]}` : `The browser got ${ctx.show(late.text())}.`);
  late.close();

  const slow = await world({ readMs: 5000 });
  slow.publish('one');
  const short = ctx.ask(slow.web.url, { headers: { 'last-event-id': '0' } });
  await ctx.advance(1000);
  short.close();
  await ctx.advance(10_000);
  t.equal(slow.listeners.size, 0, 'The browser leaves while the store is being read: no subscription is left', 'A subscription for a browser that is gone collects events for ever.');
}
