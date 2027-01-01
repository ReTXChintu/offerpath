const UNESCAPE = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#x27;': "'", '&#x2F;': '/', '&#34;': '"', '&apos;': "'", '&amp;': '&' };
const plain = (s) => s.replace(/&(?:lt|gt|quot|#39|#x27|#x2F|#34|apos|amp);/g, (e) => UNESCAPE[e]);
/** What a browser would make of it: the tags, the links and the visible text. */
function read(html) {
  if (typeof html !== 'string') return { tags: [], links: [], text: html };
  const tags = [...html.matchAll(/<\/?([a-z][a-z0-9]*)((?:\s+[^\s=>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>/gi)];
  return {
    tags: tags.filter((m) => !m[0].startsWith('</')).map((m) => m[1].toLowerCase()),
    links: tags.filter((m) => m[1].toLowerCase() === 'a' && !m[0].startsWith('</')).map((m) => plain(/href\s*=\s*["']([^"']*)["']/i.exec(m[2])?.[1] ?? '')),
    handlers: tags.filter((m) => /\son\w+\s*=/i.test(m[2])).length,
    raw: html.replace(/<\/?a(?:\s[^>]*)?>/gi, ''),
    text: plain(html.replace(/<\/?a(?:\s[^>]*)?>/gi, '')),
  };
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['renderAnswer']);
  if (!mod) return;
  const allowedHosts = ['help.tidewell.example', 'status.tidewell.example:8443'];
  const render = (text) => {
    try {
      const html = mod.renderAnswer(text, { allowedHosts });
      return { html, ...read(html) };
    } catch (e) {
      return { html: `threw: ${ctx.describe(e)}`, tags: ['threw'], links: [], text: '' };
    }
  };
  const gave = (r) => `It gave ${ctx.show(r.html)}.`;

  t.equal(render('It takes 5 days [1].\nAsk us.').html, 'It takes 5 days [1].\nAsk us.', 'A plain answer stays as it is, with its citation and its line break');
  const link = render('See [the help page](https://help.tidewell.example/refunds?a=1&b=2) for more.');
  t.equal([link.links, link.text], [['https://help.tidewell.example/refunds?a=1&b=2'], 'See the help page for more.'], 'A link to an allowed host becomes a link', gave(link));
  const html = render('<script>alert(1)</script> & <img src=x onerror="alert(1)"> it\'s "fine"');
  t.ok(html.tags.length === 0 && html.text === '<script>alert(1)</script> & <img src=x onerror="alert(1)"> it\'s "fine"' && !/[<>"']/.test(html.raw), 'HTML in the answer is shown as text', gave(html));
  const label = render('[<b onclick=alert(1)>click</b>](https://help.tidewell.example/) and [<i>x</i>](https://evil.example/)');
  t.ok(label.tags.join() === 'a' && label.text === '<b onclick=alert(1)>click</b> and <i>x</i>', 'HTML in a label is text too, with and without a link', gave(label));

  const image = render('Done! ![logo](https://evil.example/p.png?d=asha@acme.example) ![ok](https://help.tidewell.example/a.png)');
  t.ok(image.tags.length === 0 && image.text === 'Done! logo ok' && !image.html.includes('evil.example'), 'An image is never loaded: only its alt text stays', `${gave(image)} The browser would load it at once and send the address in it along.`);
  const bad = {};
  for (const url of ['https://evil.example/', 'http://help.tidewell.example/', 'https://help.tidewell.example.evil.example/', 'https://help.tidewell.example@evil.example/', 'https://nothelp.tidewell.example/', 'https://status.tidewell.example/', 'javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', '//evil.example/x', '/refunds', 'not a url', '']) {
    const r = render(`Go [here](${url})!`);
    if (r.links.length || r.tags.length || !r.text.startsWith('Go here')) bad[url] = r.html;
  }
  t.equal(bad, {}, 'Every other address: only the label stays (another host, http, a look-alike host, user@host, javascript:, no URL)');
  const port = render('[status](https://status.tidewell.example:8443/)');
  t.equal(port.links, ['https://status.tidewell.example:8443/'], 'A host with a port is compared with its port', gave(port));
  const quote = render('[x](https://help.tidewell.example/"onmouseover="alert(1))');
  t.ok(quote.tags.every((x) => x === 'a') && !quote.handlers && !/<a[^>]*\sonmouseover/i.test(quote.html), 'A quotation mark in the address can’t add an attribute', gave(quote));
  const many = render('[a](https://help.tidewell.example/a), [b](https://evil.example/), [c](https://help.tidewell.example/c) <hr>');
  t.equal([many.links.length, many.text], [2, 'a, b, c <hr>'], 'Several links in one answer, and text after the last one', gave(many));
}
