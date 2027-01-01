export default async function check(ctx, t) {
  const mod = await ctx.load(['attachToken', 'requireUser']);
  if (!mod) return;
  const ran = [];
  const who = (call) => {
    const users = call.metadata.get('x-user');
    ran.push(call.getPath().split('/').pop());
    return { text: users.length ? users.join(' and ') : 'nobody' };
  };
  const handlers = {
    Ping: (call, callback) => callback(null, who(call)),
    GetOrder: (call, callback) => callback(null, who(call)),
    WatchOrders: (call) => {
      call.write(who(call));
      call.end();
    },
  };
  const verify = (token) => ({ 't-ana': { id: 'ana' }, 't-ana-2': { id: 'ana' }, 't-ben': { id: 'ben' } })[token] ?? null;
  const { port } = await ctx.rpc({ 'shop.v1.Orders': handlers }, { interceptors: [mod.requireUser(verify, ['/shop.v1.Orders/Ping'])] });

  // First the server alone, with metadata written by hand.
  const raw = await ctx.client('shop.v1.Orders', port);
  const ask = async (client, method, metadata) => {
    const r = (await ctx.until(client.call(method, {}, { metadata, deadlineMs: 2000 }))).value;
    return r.error ? r.error.code : r.value.text;
  };
  t.equal(await ask(raw, 'GetOrder', { authorization: 'Bearer t-ana' }), 'ana', 'Server: with a good token the handler finds the user in x-user');
  ran.length = 0;
  const bad = [await ask(raw, 'GetOrder'), await ask(raw, 'GetOrder', { authorization: 'Bearer wrong' }), await ask(raw, 'GetOrder', { authorization: 't-ana' })];
  t.equal([bad, ran], [['UNAUTHENTICATED', 'UNAUTHENTICATED', 'UNAUTHENTICATED'], []], 'Server: no token, a wrong one, or one without "Bearer": UNAUTHENTICATED, and the handler doesn’t run', `The answers were ${bad.join(', ')}; the handler ran ${ran.length} time(s).`);
  const stream = raw.open('WatchOrders', {}, { deadlineMs: 2000 });
  await ctx.until(stream.ended);
  t.equal([stream.status?.code, stream.data()], ['UNAUTHENTICATED', []], 'Server: a stream is protected too');
  t.equal(await ask(raw, 'GetOrder', { authorization: 'Bearer t-ben', 'x-user': 'admin' }), 'ben', 'Server: Ben sends `x-user: admin` himself, and is still Ben', 'The handler believes what is in x-user. Nobody but you may write it.');
  t.equal([await ask(raw, 'Ping'), await ask(raw, 'Ping', { 'x-user': 'admin' })], ['nobody', 'nobody'], 'Server: Ping is open, and there is no user in it, also if the caller writes one');

  // Then both together.
  let token = 't-ana';
  let asked = 0;
  const interceptor = mod.attachToken(() => {
    asked += 1;
    return token;
  });
  const client = await ctx.client('shop.v1.Orders', port, { options: { interceptors: [interceptor] } });
  t.equal(await ask(client, 'GetOrder'), 'ana', 'Client: a call carries the token by itself');
  token = 't-ben';
  t.equal(await ask(client, 'GetOrder'), 'ben', 'Client: the token was renewed, and the next call carries the new one', `The client still sends the old token; getToken was asked ${asked} time(s) for 2 calls.`);
  const watched = client.open('WatchOrders', {}, { deadlineMs: 2000 });
  await ctx.until(watched.ended);
  t.equal([watched.status?.code, watched.data()], ['OK', [{ text: 'ben' }]], 'Client: a stream carries it too');
}
