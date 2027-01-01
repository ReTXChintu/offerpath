export async function setup(m) {
  await m.sh(`mkdir -p /var/log/importer /var/backups/shop
echo '{"sku":"cap","id":1}' > /var/lib/shop-api/orders.jsonl; chown shop:shop /var/lib/shop-api/orders.jsonl
# The orders' file must need a new block for the next order.
head -c 4075 /dev/zero | tr '\\0' ' ' | sed 's/^/{"sku":"pen","note":"/; s/$/"}/' >> /var/lib/shop-api/orders.jsonl
echo 'importer: run finished, 812 files' > /var/log/importer/importer.log
fallocate -l 24M /var/backups/shop/orders-2026-11-05.dump
fallocate -l $(( $(df --output=avail -k / | tail -1) * 1024 )) /var/log/importer/trace.log.1
while head -c 65536 /dev/zero >> /var/log/importer/trace.log.1; do :; done 2>/dev/null
sync`);
}

export default async function check(m, t) {
  const avail = Number(await m.out('df --output=avail -k / | tail -1'));
  t.ok(avail > 20_000, 'The disk has room again', `Only ${avail} KB are free on /. Look for the biggest files.`);
  const post = await m.http('http://localhost/orders', { method: 'POST', body: '{"sku":"mug","from":"check"}' });
  t.equal(post.status, 201, 'A new order is saved', `The app answers ${post.status}: ${post.body.trim()}`);
  const orders = (await m.read('/var/lib/shop-api/orders.jsonl')) ?? '';
  t.ok(orders.startsWith('{"sku":"cap","id":1}') && orders.includes('"pen"'), 'The old orders are still there', 'The orders’ file was emptied or deleted. That was the data, not the rubbish.');
  t.equal((await m.stat('/var/backups/shop/orders-2026-11-05.dump'))?.size, 24 * 1048576, 'The backup is still there', 'Yesterday’s backup is gone. It was big, but it was the only copy.');
  for (const s of ['shop-api', 'nginx']) t.equal((await m.service(s)).active, 'active', `${s} is running`);
}
