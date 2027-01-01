import { createServer } from 'node:http';

const SHOP = 'https://shop.test';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createGate']);
  if (!mod) return;
  const seen = [];
  const gate = mod.createGate({
    origins: [SHOP, 'https://admin.shop.test'],
    onConnect: (ws, userId) => {
      seen.push(userId);
      ws.on('error', () => {});
    },
  });
  const server = createServer();
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {});
    gate.upgrade(req, socket, head);
  });
  const port = await ctx.listen(server);
  const visit = async (ticket, origin = SHOP, name = 'client') => {
    const view = await ctx.ws(`ws://127.0.0.1:${port}/live${ticket === undefined ? '' : `?ticket=${encodeURIComponent(ticket)}`}`, { origin, name });
    await ctx.advance(10);
    return view;
  };

  const ticket = gate.issue('ana');
  t.ok(typeof ticket === 'string' && ticket.length >= 16 && !ticket.includes('ana') && ticket !== gate.issue('ana'), 'A ticket is random: long, without the user in it, and new each time', `issue('ana') gave ${ctx.show(ticket)}.`);
  const ana = await visit(ticket, SHOP, 'ana');
  t.equal([ana.status, seen], [101, ['ana']], 'A good ticket connects, and onConnect gets the user');
  const again = await visit(ticket);
  t.equal(again.status, 401, 'The same ticket a second time: 401', 'Somebody read the address in a log and used it again.');

  const wrong = [(await visit('ticket-ana')).status, (await visit(undefined)).status];
  t.equal(wrong, [401, 401], 'An invented ticket and no ticket at all: 401');
  const fresh = gate.issue('ben');
  const late = gate.issue('ben');
  await ctx.advance(25_000);
  const ben = await visit(fresh, SHOP, 'ben');
  await ctx.advance(6000);
  t.equal([ben.status, (await visit(late)).status], [101, 401], 'A ticket is good for 25 seconds, but not for 31');

  const evil = [];
  for (const origin of ['https://evil.test', 'https://shop.test.evil.test', undefined]) {
    const view = await ctx.ws(`ws://127.0.0.1:${port}/live?ticket=${gate.issue('ana')}`, { origin });
    evil.push(view.status);
  }
  t.equal(evil, [403, 403, 403], 'Another website, a similar name and no Origin at all: 403', `For https://evil.test, https://shop.test.evil.test and no Origin the answers were ${evil.join(', ')}.`);

  const phone = await visit(gate.issue('ana'), 'https://admin.shop.test', 'ana’s phone');
  const before = seen.length;
  gate.signOut('ana');
  await ctx.advance(50);
  t.equal([ana.close?.code, phone.close?.code], [4401, 4401], 'Signing out closes both of her connections with 4401', `Her connections: ${[ana, phone].map((c) => (c.close ? `closed with ${c.close.code}` : 'still open')).join(', ')}. They were checked once, and would stay open for ever.`);
  t.ok(ben.open, 'Ben stays connected');
  gate.signOut('nobody');
  t.equal(seen.length, before, 'Signing out somebody who isn’t connected does nothing');
}
