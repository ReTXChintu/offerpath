export default async function check(ctx, t) {
  const scripts = await ctx.all('script[src]');
  const find = (name) => scripts.find((s) => s.attrs.src.endsWith(name));
  const has = (s, attr) => !!s && attr in s.attrs;
  const analytics = find('analytics.js');
  const vendor = find('vendor.js');
  const app = find('app.js');
  if (!t.ok(!!analytics && !!vendor && !!app, 'The three scripts are still loaded', 'Keep the three script tags and their src addresses.')) return;

  t.ok(has(analytics, 'async'), 'analytics.js is async: it never blocks the page', 'analytics.js still stops the parser while it downloads. Nothing depends on it, so it can run whenever it arrives.');
  t.ok(has(vendor, 'defer') && !has(vendor, 'async'), 'vendor.js is deferred', has(vendor, 'async') ? 'vendor.js is async, so it may run after app.js, which needs it.' : 'vendor.js still stops the parser while it downloads.');
  t.ok(has(app, 'defer') && !has(app, 'async'), 'app.js is deferred: #app exists when it runs', has(app, 'async') ? 'app.js is still async: it may run before vendor.js has loaded, or before #app exists. With both attributes on one tag, async wins.' : 'app.js needs the document and vendor.js. Run it after parsing.');

  const order = scripts.map((s) => s.attrs.src);
  t.ok(order.indexOf(vendor.attrs.src) < order.indexOf(app.attrs.src), 'vendor.js comes before app.js', 'Deferred scripts run in source order: put the vendor.js tag before the app.js tag.');
  const blocking = scripts.filter((s) => !has(s, 'async') && !has(s, 'defer') && lower(s.attrs.type) !== 'module');
  t.ok(blocking.length === 0, 'No script blocks the parser', `${plural(blocking.length, 'script still blocks', 'scripts still block')} the parser.`);
  t.ok((await ctx.count('head > script[src]')) === 3, 'All three stay in the head', 'Keep the three tags in the head: with defer and async they no longer need to be at the end of the body.');
}
