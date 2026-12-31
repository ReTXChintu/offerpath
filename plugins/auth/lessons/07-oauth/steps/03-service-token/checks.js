export default async function check(ctx, t) {
  const mod = await ctx.load(['createServiceToken']);
  if (!mod) return;
  const idp = await ctx.provider({ clients: [{ id: 'archiver', secret: 'made-up-secret', scopes: ['invoices:read', 'archive:write'] }] });
  const make = (over = {}) => mod.createServiceToken({ tokenUrl: idp.endpoints.token, clientId: 'archiver', clientSecret: 'made-up-secret', scope: 'invoices:read', ...over });
  const calls = () => idp.calls('/token').length;
  const getToken = make();

  const many = await Promise.all(Array.from({ length: 50 }, () => getToken()));
  t.ok(typeof many[0] === 'string' && many[0].split('.').length === 3, 'It gives an access token', `It gave ${ctx.show(many[0])}.`);
  t.equal(idp.calls('/token')[0]?.body?.grant_type, 'client_credentials', 'It asks with the client credentials grant');
  t.equal([calls(), new Set(many).size], [1, 1], 'Fifty callers at the same moment share one request', `There were ${calls()} token requests.`);
  const { scope } = JSON.parse(Buffer.from(many[0].split('.')[1], 'base64url'));
  t.equal(scope, 'invoices:read', 'It asks only for the scope it was given');

  ctx.clock.advance(4 * 60_000);
  t.equal([await getToken(), calls()], [many[0], 1], 'After 4 of its 5 minutes the token is used again');
  ctx.clock.advance(40_000);
  const renewed = await Promise.all([getToken(), getToken(), getToken()]);
  t.ok(renewed[0] !== many[0] && new Set(renewed).size === 1 && calls() === 2, 'Twenty seconds before the end there is a new one, again with one request', renewed[0] === many[0] ? 'It still gives the old token, which will expire on the way.' : `There were ${calls() - 1} new requests.`);

  idp.faults.token = { status: 503, body: { error: 'temporarily_unavailable' } };
  const fresh = make();
  const failed = await ctx.attempt(() => fresh());
  t.ok(failed.error instanceof Error, 'A failed request rejects', `It gave ${ctx.show(failed.value)}.`);
  idp.faults.token = null;
  const retry = await ctx.attempt(() => fresh());
  t.ok(typeof retry.value === 'string', 'The next call tries again', retry.error ? `It still rejects: ${ctx.describe(retry.error)}` : 'It gave no token.');
}
