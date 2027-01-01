export default async function check(ctx, t) {
  const mod = await ctx.load(['createStream']);
  if (!mod) return;
  const stream = mod.createStream();
  const web = await ctx.serve((req, res) => stream.handler(req, res));
  const why = () => (web.errors.length ? `Your handler threw: ${web.errors[0]}` : undefined);

  const raw = ctx.ask(`${web.url}/events`);
  await ctx.advance(100);
  t.equal(raw.status, 200, 'The headers come at once, before the first event', why() ?? 'The browser has no answer yet, so it can’t tell "connected, no news" from "the server hangs". Node holds the headers back until you send them.');
  t.ok(/^text\/event-stream/.test(raw.headers['content-type'] ?? '') && /no-cache|no-store/.test(raw.headers['cache-control'] ?? ''), 'The content type and cache-control are right', `content-type is ${ctx.show(raw.headers['content-type'])}, cache-control is ${ctx.show(raw.headers['cache-control'])}.`);
  raw.close();
  await ctx.advance(10);

  const a = ctx.eventSource(`${web.url}/events`);
  const b = ctx.eventSource(`${web.url}/events`);
  await ctx.advance(10);
  if (a.failed) return t.fail('A browser accepts the stream', `EventSource gave up: ${a.failed}.`);
  stream.send('status', 'On its way');
  await ctx.advance(10);
  const events = (es) => es.events.map((e) => [e.type, e.data]);
  t.equal([events(a), events(b)], [[['status', 'On its way']], [['status', 'On its way']]], 'An event reaches every open browser', 'A browser reports an event when it sees the empty line after it.');
  stream.send('note', 'Ring twice.\nThe bell is broken.');
  await ctx.advance(10);
  t.equal(events(a)[1], ['note', 'Ring twice.\nThe bell is broken.'], 'Text with two lines arrives with two lines', `The browser got ${ctx.show(events(a)[1])}. A line without a field name is dropped.`);

  const before = a.comments;
  await ctx.advance(60_000);
  t.ok(a.comments - before >= 3 && a.comments - before <= 5, 'A comment every 15 seconds keeps the connection open', `In a quiet minute the browser got ${a.comments - before} comment lines; 4 were expected.`);
  t.equal(a.events.length, 2, 'The comments are no events for the browser');

  t.equal(stream.clients(), 2, '`clients()` counts the open streams: 2, the first visitor has left');
  a.close();
  b.close();
  await ctx.advance(10);
  stream.send('status', 'Delivered');
  await ctx.advance(10);
  t.equal([stream.clients(), ctx.clock.pending()], [0, 0], 'Everybody has left: no stream and no timer stays', `clients() is ${stream.clients()}, and ${ctx.clock.pending()} timer(s) still run. Each one would write to a dead connection for ever.`);
}
