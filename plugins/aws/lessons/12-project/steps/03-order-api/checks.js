const T = 'op-project-orders';
const Q = 'op-project-fulfilment';

export async function setup(ctx) {
  await ctx.createTable(T, 'orderId');
  await ctx.createQueue(Q);
}

const orderEvent = (key, body) => ({
  resource: '/orders',
  path: '/orders',
  httpMethod: 'POST',
  headers: key ? { 'content-type': 'application/json', 'idempotency-key': key } : { 'content-type': 'application/json' },
  pathParameters: null,
  queryStringParameters: null,
  requestContext: { requestId: 'r-1', stage: 'prod' },
  body: typeof body === 'string' ? body : JSON.stringify(body),
  isBase64Encoded: false,
});

const EVENTS = [
  { name: 'POST /orders (k-1)', event: orderEvent('k-1', { items: [{ sku: 'A1', qty: 2 }] }) },
  { name: 'POST /orders (k-1 again)', event: orderEvent('k-1', { items: [{ sku: 'A1', qty: 2 }] }) },
  { name: 'POST /orders (k-2, no items)', event: orderEvent('k-2', { items: [] }) },
  { name: 'POST /orders (no key)', event: orderEvent(null, { items: [{ sku: 'B2', qty: 1 }] }) },
  { name: 'POST /orders (k-3, not JSON)', event: orderEvent('k-3', 'not json') },
];

export default async function check(ctx, t) {
  const mod = await ctx.load(['handler']);
  if (!mod) return;
  const inv = await ctx.invoke(mod.handler, EVENTS);
  const code = inv.map((i) => i.result?.statusCode);
  const body = (i) => ctx.parseJson(inv[i]?.result?.body);
  const threw = inv.filter((i) => i.error);
  t.ok(threw.length === 0, 'The handler never throws', `The handler threw on ${threw.map((i) => `${i.name} (${i.error})`).join(', ')}. Answer 400 or 500 instead.`);
  t.ok(code[0] === 201 && body(0)?.orderId === 'k-1', 'A new order → 201 { orderId: "k-1" }', `The first call should give 201 with orderId k-1; got ${ctx.show(code[0])} ${ctx.show(inv[0]?.result?.body)}.`);
  t.ok(code[1] === 200 && body(1)?.orderId === 'k-1', 'The retry → 200 with the same order', `The retry should give 200 with the same orderId; got ${ctx.show(code[1])}.`);
  t.equal(code[2], 400, 'Empty items → 400', `Empty items should give 400; got ${ctx.show(code[2])}.`);
  t.equal(code[3], 400, 'No Idempotency-Key → 400', `A missing key should give 400; got ${ctx.show(code[3])}.`);
  t.equal(code[4], 400, 'A body that is not JSON → 400', `A body that isn't JSON should give 400; got ${ctx.show(code[4])}.`);
  const items = (await ctx.items(T)) ?? [];
  t.ok(items.length === 1 && items[0].orderId === 'k-1', 'Exactly one order is saved', `The table should hold only order k-1; found ${ctx.show(items.map((i) => i.orderId))}.`);
  const jobs = await ctx.bodies(Q);
  t.ok(jobs.length === 1 && jobs[0]?.orderId === 'k-1', 'Exactly one fulfilment job is queued', `The queue should hold one job for k-1; found ${jobs.length}. Don't queue it again on a retry.`);
}
