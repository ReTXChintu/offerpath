export default async function check(ctx, t) {
  const mod = await ctx.load(['safeReturnTo']);
  if (!mod) return;
  const HOME = 'https://shop.test';
  const run = (value) => {
    try {
      return mod.safeReturnTo(value);
    } catch (e) {
      return `it threw: ${e.message}`;
    }
  };
  t.equal([run('/orders'), run('/orders?page=2#latest'), run('/')], ['/orders', '/orders?page=2#latest', '/'], 'Places on the own site come back, with query and hash');
  const full = run('https://shop.test/orders?page=2');
  t.ok(full === '/orders?page=2' || full === 'https://shop.test/orders?page=2', 'The full address of the own site is fine too', `It gave ${ctx.show(full)}.`);
  t.equal([run(undefined), run(null), run(''), run(['/a', '/b']), run({ a: 1 })], ['/', '/', '/', '/', '/'], 'A missing value, a list or an object: /');

  // Where would the browser end up?
  const lands = (value) => {
    const answer = run(value);
    try {
      return new URL(answer, `${HOME}/login`);
    } catch {
      return { origin: 'nowhere', href: answer };
    }
  };
  const group = (label, values, why) => {
    const bad = values.find((v) => lands(v).origin !== HOME || run(v) !== '/');
    t.ok(bad === undefined, label, `${ctx.show(bad)} gives ${ctx.show(run(bad))}, and the browser goes to ${lands(bad).href}. ${why ?? ''}`.trim());
  };
  group('Another site: /', ['https://evil.test', 'http://shop.test/orders', 'https://shop.test.evil.test/', 'https://shop.test@evil.test/']);
  group('Two slashes: /', ['//evil.test', '///evil.test', '//evil.test/orders'], 'Two slashes at the start mean "the same scheme, another host".');
  group('Backslashes: /', ['/\\evil.test', '\\\\evil.test', '\\/evil.test'], 'A browser reads a backslash as a slash.');
  group('Tabs and line breaks: /', ['/\t/evil.test', '/\n/evil.test', '\t//evil.test'], 'A browser drops them before it reads the address.');
  group('javascript: and data: are no places', ['javascript:alert(1)', 'data:text/html,x', 'JAVASCRIPT:alert(1)']);
  group('A path that turns into two slashes: /', ['/.//evil.test', '/x/..//evil.test'], 'Look at the path you are about to give back.');
}
