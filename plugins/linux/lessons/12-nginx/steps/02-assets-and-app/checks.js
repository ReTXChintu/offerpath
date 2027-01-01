export const lab = { file: '/etc/nginx/sites-available/shop', owner: 'root' };

export async function setup(m) {
  await m.put('/srv/shop/public/assets/app.js', "console.log('shop');\n", { owner: 'deploy' });
  await m.put('/srv/shop/public/secret-notes.txt', 'not for the public\n', { owner: 'deploy' });
}

export default async function check(m, t) {
  const test = await m.sh('nginx -t');
  m.show(`$ sudo nginx -t\n${test.err}`);
  if (!t.ok(test.code === 0, 'nginx -t accepts the file', test.err.trim().split('\n')[0])) return;
  await m.sh('systemctl reload nginx; sleep 1');
  const get = async (path) => {
    const r = await m.sh(`curl -sS -i -m 10 http://10.0.0.10${path}`);
    const [head, ...body] = r.out.split('\r\n\r\n');
    return { status: Number(head.split(' ')[1]) || 0, head, body: body.join('\r\n\r\n') };
  };
  const asset = await get('/assets/app.js');
  m.show(`$ curl -i http://10.0.0.10/assets/app.js\n${asset.head.replace(/\r/g, '')}`);
  t.ok(asset.status === 200 && asset.body === "console.log('shop');\n", '/assets/app.js comes from the folder', `The status is ${asset.status}. nginx says: ${(await m.out('tail -1 /var/log/nginx/error.log')).slice(0, 220) || 'nothing'}`);
  t.ok(/^server: nginx/im.test(asset.head) && /max-age=2592000\b/i.test(asset.head), 'Browsers may keep it for 30 days', 'There is no Cache-Control header with 30 days (2592000 seconds).');
  t.equal((await get('/assets/nothing.js')).status, 404, 'A file that isn’t there is a 404');
  const old = await get('/old-orders');
  t.ok(old.status === 301 && /^location: (http:\/\/[^/]+)?\/orders\s*$/im.test(old.head), '/old-orders sends the browser to /orders with 301', `The status is ${old.status}, and the address is: ${/^location: (.*)$/im.exec(old.head)?.[1]?.trim() ?? 'not there'}.`);
  const health = await get('/health');
  t.ok(health.status === 200 && health.body.includes('"ok"'), 'Everything else goes to the app', `/health answers ${health.status}.`);
  t.ok((await get('/secret-notes.txt')).status !== 200, 'Other files of that folder are not public', 'http://…/secret-notes.txt shows a file that is next to the folder assets.');
  await m.sh('ip netns exec backup-1 curl -s -m 10 http://10.0.0.10/orders; sleep 1');
  const line = await m.out("journalctl -u shop-api -o cat --no-pager -n 20 | grep 'GET /orders' | tail -1");
  t.ok(line.includes('client=10.0.0.30'), 'The app knows the client’s address', `The request came from 10.0.0.30, but the app logged: ${line || 'nothing'}`);
}
