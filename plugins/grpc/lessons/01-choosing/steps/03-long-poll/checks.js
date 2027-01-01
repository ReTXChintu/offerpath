export default async function check(ctx, t) {
  const mod = await ctx.load(['createNews']);
  if (!mod) return;
  const news = mod.createNews();
  const web = await ctx.serve((req, res) => news.handler(req, res));
  const why = () => (web.errors.length ? `Your handler threw: ${web.errors[0]}` : undefined);
  const ask = (after) => ctx.ask(`${web.url}/news?after=${after}`);

  news.publish('Order received');
  news.publish('Cooking');
  const first = ask(0);
  await ctx.advance(10);
  t.equal([first.status, first.json(), first.endedAt], [200, { items: [{ id: 1, text: 'Order received' }, { id: 2, text: 'Cooking' }] }, 0], 'There is news already: all of it comes at once', why());
  const some = ask(1);
  await ctx.advance(10);
  t.equal(some.json(), { items: [{ id: 2, text: 'Cooking' }] }, '`after=1` brings only what is newer than 1', why());

  const a = ask(2);
  const b = ask(2);
  await ctx.advance(7000);
  t.ok(a.endedAt === null && news.waiting() === 2, 'Nothing new: both requests wait', `After 7 seconds the answer was ${ctx.show(a.endedAt === null ? 'not there' : [a.status, a.text()])}, and waiting() is ${ctx.show(news.waiting())} (2 requests are open).`);
  news.publish('On its way');
  await ctx.advance(10);
  const item = { items: [{ id: 3, text: 'On its way' }] };
  t.equal([a.json(), b.json()], [item, item], 'A publish answers everybody who waits', why());
  t.equal(news.waiting(), 0, 'And nobody waits any more');

  const patient = ask(3);
  await ctx.advance(24_000);
  const early = patient.endedAt;
  await ctx.advance(2000);
  t.equal([early, patient.status, patient.text()], [null, 204, ''], 'After 25 seconds without news: 204 and no body', patient.endedAt === null ? 'After 26 seconds there was still no answer. A proxy would cut this request soon.' : why());

  const gone = ask(3);
  await ctx.advance(1000);
  gone.close();
  await ctx.advance(10);
  t.equal(news.waiting(), 0, 'A browser that goes away is forgotten');
  news.publish('Delivered');
  const last = ask(4);
  await ctx.advance(1000);
  news.publish('Thank you');
  await ctx.advance(10);
  const timers = ctx.clock.pending();
  await ctx.advance(30_000);
  t.equal([last.status, timers, web.errors.length], [200, 0, 0], 'No timer stays behind for an answered request, and nothing fails later', web.errors.length ? why() : `${timers} timer(s) still run. Clear the timer of a request that got its answer.`);
}
