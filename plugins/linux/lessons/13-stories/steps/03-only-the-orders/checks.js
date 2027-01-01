const OLD = Array.from({ length: 30 }, (_, i) => `{"id":${i + 1},"sku":"${['mug', 'cap', 'pen'][i % 3]}"}`).join('\n') + '\n';

export async function setup(m) {
  await m.put('/var/lib/shop-api/orders.jsonl', OLD, { owner: 'root', mode: '644' });
}

export default async function check(m, t) {
  const r = await m.http('http://localhost/orders', { method: 'POST', body: '{"sku":"mug","from":"check"}' });
  t.equal(r.status, 201, 'A new order is saved', `The app answers ${r.status}: ${r.body.trim()}`);
  const now = (await m.read('/var/lib/shop-api/orders.jsonl')) ?? '';
  t.ok(now.includes('"from":"check"'), 'It is in the file with the other orders', 'The order was accepted, but it isn’t in /var/lib/shop-api/orders.jsonl.');
  t.ok(now.startsWith(OLD), 'All restored orders are still there', 'The 30 restored orders are not at the start of the file any more.');
  const s = await m.stat('/var/lib/shop-api/orders.jsonl');
  const dir = await m.stat('/var/lib/shop-api');
  t.ok(s && /[0145]$/.test(s.mode) && /[0145]$/.test(dir.mode), 'Not everyone can write to it', `The file has the mode ${s?.mode}, the folder ${dir?.mode}.`);
  t.equal((await m.service('shop-api')).user, 'shop', 'The service still runs as shop, not as root');
}
