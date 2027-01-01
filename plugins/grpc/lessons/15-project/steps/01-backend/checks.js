export default async function check(ctx, t) {
  const p = await ctx.protos();
  if (!p) return;
  const track = p.services['shop.v1.Tracking']?.methods.find((m) => m.name === 'Track');
  const fields = p.messages['shop.v1.Update']?.fields.map((f) => f.name);
  t.ok(track?.response.stream && !track.request.stream && ['order_id', 'version', 'status', 'lat', 'lng'].every((n) => fields?.includes(n)), 'tracking.proto has the message Update and the streaming method Track', track ? `Track returns ${track.response.stream ? 'a stream' : 'one message'}, and Update has ${fields?.join(', ') ?? 'not been written'}.` : 'There is no method Track in the service shop.v1.Tracking.');
  const mod = await ctx.load(['createTracking']);
  if (!mod || !t.results.at(0).ok) return;
  const tracking = mod.createTracking();
  const { port } = await ctx.rpc({ 'shop.v1.Tracking': tracking.handlers });
  const client = await ctx.client('shop.v1.Tracking', port);
  let n = 0;
  const report = async (orderId, status, more = {}) => {
    const r = (await ctx.until(client.call('Report', { reportId: `r${++n}`, orderId, status, lat: 52.5, lng: 13.4, ...more }, { deadlineMs: 2000 }))).value;
    return r.value?.version ?? r.error.code;
  };
  const follow = async (orderId, after = 0, options) => {
    const s = client.open('Track', { orderId, after }, options);
    await ctx.advance(10);
    return s;
  };
  const seen = (s) => s.data().map((u) => `${u.version} ${u.status}`);

  t.equal([await report('o1', 'COOKING'), await report('o1', 'ON_THE_WAY', { reportId: 'twice' }), await report('o2', 'COOKING')], [1, 2, 1], 'Report: versions count up for each order');
  t.equal([await report('', 'COOKING'), await report('o3', 'COOKING', { lat: 91 }), await report('o3', 'COOKING', { lat: -91 })], ['INVALID_ARGUMENT', 'INVALID_ARGUMENT', 'INVALID_ARGUMENT'], 'Report: no order, or a place that doesn’t exist: INVALID_ARGUMENT');

  const a = await follow('o1');
  t.equal(a.data()[0], { orderId: 'o1', version: 1, status: 'COOKING', lat: 52.5, lng: 13.4 }, 'Track: an update has all its fields');
  const b = await follow('o1', 1);
  t.equal([seen(a), seen(b)], [['1 COOKING', '2 ON_THE_WAY'], ['2 ON_THE_WAY']], 'Track: after 0 brings everything, after 1 only what is newer');
  t.equal(tracking.watching(), 2, 'Track: watching() counts the two open streams');
  t.equal([await report('o1', 'ON_THE_WAY', { reportId: 'twice' }), seen(a).length], [2, 2], 'Report: the same report again gives the same version, and no second update', 'The courier’s app got no answer the first time and sent it again.');
  await report('o1', 'ON_THE_WAY', { lat: 52.6 });
  await report('o2', 'ON_THE_WAY');
  await ctx.advance(10);
  t.equal([seen(a).at(-1), seen(b).at(-1), a.data().at(-1).lat], ['3 ON_THE_WAY', '3 ON_THE_WAY', 52.6], 'Track: a new update reaches both, and nothing of other orders');

  b.cancel();
  await ctx.advance(10);
  t.equal(tracking.watching(), 1, 'Track: one caller leaves, and watching() is 1');
  await report('o1', 'DELIVERED', { reportId: 'last' });
  await ctx.advance(10);
  t.equal([seen(a).at(-1), a.status?.code, tracking.watching()], ['4 DELIVERED', 'OK', 0], 'Track: after DELIVERED the stream ends with OK, and nobody is watching', `The stream ${a.status ? `ended with ${a.status.code}` : 'is still open'}, and watching() is ${tracking.watching()}.`);
  t.equal([await report('o1', 'COOKING'), await report('o1', 'DELIVERED', { reportId: 'last' })], ['FAILED_PRECONDITION', 4], 'Report: after that FAILED_PRECONDITION, but the repeated last report still gets its version');

  const late = [await follow('o1', 2, { deadlineMs: 1000 }), await follow('o1', 4, { deadlineMs: 1000 })];
  await ctx.advance(1500);
  t.equal(late.map((s) => [seen(s), s.status?.code]), [[['3 ON_THE_WAY', '4 DELIVERED'], 'OK'], [[], 'OK']], 'Track: of a delivered order the rest comes, then the end. Also when there is no rest');
  const none = await follow('o99');
  t.equal(none.status?.code, 'NOT_FOUND', 'Track: an unknown order is NOT_FOUND');
  t.equal(tracking.watching(), 0, 'In the end nobody is watching');
}
