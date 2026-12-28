const apiEvent = (httpMethod, path, query = null) => ({
  resource: path,
  path,
  httpMethod,
  headers: {},
  queryStringParameters: query,
  pathParameters: null,
  requestContext: { requestId: 'req-1', stage: 'prod' },
  body: null,
  isBase64Encoded: false,
});

const EVENTS = [
  { name: 'GET /health', event: apiEvent('GET', '/health') },
  { name: 'GET /products?limit=2', event: apiEvent('GET', '/products', { limit: '2' }) },
  { name: 'GET /products?limit=abc', event: apiEvent('GET', '/products', { limit: 'abc' }) },
  { name: 'POST /products', event: apiEvent('POST', '/products') },
  { name: 'GET /products', event: apiEvent('GET', '/products') },
];

export default async function check(ctx, t) {
  const mod = await ctx.load(['handler']);
  if (!mod) return;
  const inv = await ctx.invoke(mod.handler, EVENTS);
  const res = (i) => inv[i]?.result;
  const body = (r) => (typeof r?.body === 'string' ? ctx.parseJson(r.body) : undefined);
  const threw = inv.filter((i) => i.error);
  t.ok(threw.length === 0, 'The handler never throws', `The handler threw on ${threw.map((i) => `${i.name} (${i.error})`).join(', ')}. Is queryStringParameters null there?`);
  t.ok(inv.every((i) => typeof i.result?.body === 'string' && Object.keys(i.result?.headers ?? {}).some((k) => k.toLowerCase() === 'content-type')), 'Every response has the header and a string body', 'Give every response the Content-Type header and a JSON string body.');
  t.ok(res(0)?.statusCode === 200 && body(res(0))?.status === 'ok', 'GET /health → 200 { status: "ok" }', `Got ${ctx.show(res(0)?.statusCode)} ${ctx.show(res(0)?.body)}.`);
  t.ok(res(1)?.statusCode === 200 && body(res(1))?.length === 2, 'limit=2 → 200 with 2 products', `Got ${ctx.show(res(1)?.statusCode)} ${ctx.show(res(1)?.body)}. Query values are strings: turn limit into a number.`);
  t.equal(res(2)?.statusCode, 400, 'limit=abc → 400', `A limit that isn't a whole number should give 400; got ${ctx.show(res(2)?.statusCode)}.`);
  t.equal(res(3)?.statusCode, 405, 'POST → 405');
  t.ok(res(4)?.statusCode === 200 && body(res(4))?.length === 3, 'No query at all → 200 with every product (10 at most)', `With no query, queryStringParameters is null; got ${ctx.show(res(4)?.statusCode)} ${ctx.show(res(4)?.body ?? inv[4]?.error)}.`);
}
