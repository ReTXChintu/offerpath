import { isIP } from 'node:net';

const PUBLIC = '203.0.113.10';
const page = (title) => ({ status: 200, headers: {}, body: `<html><head><title>${title}</title></head></html>` });
const to = (location, status = 302) => ({ status, headers: { location }, body: '' });

export default async function check(ctx, t) {
  const mod = await ctx.load(['createPreview']);
  if (!mod) return;
  const make = () => {
    const sent = [];
    const asked = [];
    const dns = {
      'news.test': [PUBLIC, '2606:4700::10'],
      'intranet.evil.test': ['10.0.0.5'],
      'mixed.evil.test': [PUBLIC, '127.0.0.1'],
      'mapped.evil.test': ['::ffff:169.254.169.254'],
      localhost: ['127.0.0.1', '::1'],
    };
    const pages = {
      'http://news.test/': page('Good news'),
      'https://news.test/a': to('/b'),
      'https://news.test/b': to('https://news.test/c', 301),
      'https://news.test/c': to('/d', 307),
      'https://news.test/d': page('Three hops later'),
      'https://news.test/loop': to('/loop'),
      'https://news.test/to-metadata': to('http://169.254.169.254/latest/credentials'),
      'https://news.test/to-file': to('file:///etc/passwd'),
      'http://rebind.evil.test/': page('Admin page of localhost'),
    };
    const preview = mod.createPreview({
      lookup: async (name) => {
        const host = name.replace(/^\[|\]$/g, '');
        asked.push(host);
        if (isIP(host)) return [host];
        if (host === 'rebind.evil.test') return asked.filter((h) => h === host).length === 1 ? [PUBLIC] : ['127.0.0.1'];
        return dns[host] ?? [];
      },
      request: async ({ url, address }) => {
        sent.push({ url, address });
        return pages[url] ?? page(`Internal: ${url}`);
      },
    });
    return { sent, preview, run: async (address) => ctx.attempt(() => preview(address)) };
  };
  const inside = (w) => w.sent.filter((s) => mod.isPrivate?.(s.address) ?? /^(127|10|169\.254|::1|::ffff)/.test(s.address ?? 'x'));

  const w = make();
  const good = await w.run('http://news.test/');
  t.equal(good.error ? ctx.describe(good.error) : good.value, 'Good news', 'A public page gives its title');
  const hops = await w.run('https://news.test/a');
  t.equal(hops.error ? ctx.describe(hops.error) : hops.value, 'Three hops later', 'Three redirects are followed, also relative ones');

  const blocked = async (label, addresses, why) => {
    const bad = [];
    for (const address of addresses) {
      const x = make();
      const r = await x.run(address);
      if (!r.error || inside(x).length) bad.push(`${address} ${r.error ? 'was requested before it was refused' : `gave ${ctx.show(r.value)}`}`);
    }
    t.ok(!bad.length, label, `${bad[0]}. ${why ?? ''}`.trim());
  };
  await blocked('localhost and 127.0.0.1, in every spelling', ['http://localhost/', 'http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/'], 'Check the address, not the text.');
  await blocked('The private network and the cloud’s metadata address', ['http://10.0.0.5/admin', 'http://192.168.1.1/', 'http://169.254.169.254/latest/credentials']);
  await blocked('A public name that points to a private address', ['http://intranet.evil.test/', 'http://mapped.evil.test/']);
  await blocked('A name with one public and one private address', ['http://mixed.evil.test/']);
  await blocked('A redirect to the metadata address', ['https://news.test/to-metadata'], 'The first address was fine, and the second one wasn’t checked.');
  await blocked('file: and other schemes, also after a redirect', ['file:///etc/passwd', 'ftp://news.test/x', 'gopher://news.test/', 'https://news.test/to-file']);

  const loop = make();
  t.ok((await loop.run('https://news.test/loop')).error && loop.sent.length <= 4, 'An endless redirect stops after three hops', `It sent ${loop.sent.length} requests.`);
  const rebind = make();
  await rebind.run('http://rebind.evil.test/');
  t.ok(rebind.sent.length === 1 ? rebind.sent[0].address === PUBLIC : !rebind.sent.length, 'It connects to the address it has checked', `The name answered ${PUBLIC} first and 127.0.0.1 the second time, and the request went to ${rebind.sent[0]?.address}.`);
  t.ok((await make().run('http://no-such-host.test/')).error, 'A name without an address is an error');
}
