const apiEvent = (httpMethod, path, { pathParameters = null, body = null } = {}) => ({
  resource: pathParameters ? '/users/{id}' : '/users',
  path,
  httpMethod,
  headers: { 'content-type': 'application/json' },
  queryStringParameters: null,
  pathParameters,
  requestContext: { requestId: 'req-1', stage: 'prod' },
  body,
  isBase64Encoded: false,
});

const EVENTS = [
  { name: 'GET /users/u-7', event: apiEvent('GET', '/users/u-7', { pathParameters: { id: 'u-7' } }) },
  { name: 'POST /users', event: apiEvent('POST', '/users', { body: JSON.stringify({ name: 'Ravi' }) }) },
  { name: 'POST /users (bad JSON)', event: apiEvent('POST', '/users', { body: '{name: Ravi' }) },
  { name: 'DELETE /users/u-7', event: apiEvent('DELETE', '/users/u-7', { pathParameters: { id: 'u-7' } }) },
];

export default async function check(ctx, t) {
  const mod = await ctx.load(['handler']);
  if (!mod) return;
  const inv = await ctx.invoke(mod.handler, EVENTS);
  const res = (i) => inv[i]?.result;
  const body = (r) => (typeof r?.body === 'string' ? ctx.parseJson(r.body) : undefined);
  const jsonHeader = (r) => Object.entries(r?.headers ?? {}).some(([k, v]) => k.toLowerCase() === 'content-type' && /application\/json/.test(v));
  const threw = inv.filter((i) => i.error);
  t.ok(threw.length === 0, 'The handler never throws', `The handler threw on ${threw.map((i) => `${i.name} (${i.error})`).join(', ')}. Behind API Gateway a throw is a 502 for the user.`);
  t.ok(inv.every((i) => typeof i.result?.body === 'string'), 'Every body is a string', 'The body must be a string: JSON.stringify the data. An object body, or no response, gives a 502.');
  t.ok(inv.every((i) => jsonHeader(i.result)), 'Every response has Content-Type: application/json', 'Add the header Content-Type: application/json to every response.');
  t.ok(res(0)?.statusCode === 200 && body(res(0))?.id === 'u-7' && body(res(0))?.name === 'User u-7', 'GET → 200 with the user', `GET should give 200 and { id: 'u-7', name: 'User u-7' }; got ${ctx.show(res(0)?.statusCode)} ${ctx.show(res(0)?.body)}.`);
  t.ok(res(1)?.statusCode === 201 && body(res(1))?.name === 'Ravi' && typeof body(res(1))?.id === 'string', 'POST → 201 with an id and the name', `POST should give 201 and { id, name: 'Ravi' }; got ${ctx.show(res(1)?.statusCode)} ${ctx.show(res(1)?.body)}.`);
  t.ok(res(2)?.statusCode === 400 && body(res(2))?.message, 'Bad JSON → 400 with a message', `A body that isn't JSON should give 400 and { message }; got ${ctx.show(res(2)?.statusCode)}.`);
  t.equal(res(3)?.statusCode, 405, 'DELETE → 405', `DELETE should give 405; got ${ctx.show(res(3)?.statusCode)}.`);
}
