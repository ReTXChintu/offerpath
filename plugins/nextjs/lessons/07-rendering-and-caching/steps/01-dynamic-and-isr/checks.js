// A request-time API makes a page dynamic; revalidate makes it ISR.
export default async function check(ctx, t) {
  ctx.has('app/exercises/16-rendering/dynamic/page.tsx', [
    [/await\s+headers\s*\(\s*\)/, 'dynamic/page.tsx reads the request with await headers()', 'Import headers from next/headers, make the page async and await it.'],
  ]);
  ctx.has('app/exercises/16-rendering/isr/page.tsx', [
    [/export\s+const\s+revalidate\s*=\s*30\b/, 'isr/page.tsx exports revalidate = 30', 'Add a top-level exported constant revalidate with the value 30.'],
    [/export\s+const\s+dynamic\s*=/, 'isr/page.tsx does not force a mode', 'ISR only needs revalidate; remove the dynamic export.', true],
  ]);
  for (const p of ['static', 'dynamic', 'isr']) {
    const r = await ctx.get(`/exercises/16-rendering/${p}`, { headers: { 'user-agent': 'offerpath-check/1.0' } });
    if (ctx.down(r)) return;
    t.ok(r.status === 200, `/exercises/16-rendering/${p} answers 200`, `Got ${r.status}. Look at the dev server output below.`);
    if (p === 'dynamic') {
      const ua = ctx.testid(r.html, 'ua');
      t.equal(ua, 'offerpath-check/1.0', 'The dynamic page shows the request\'s user-agent in data-testid="ua"', ua == null ? 'There is no <p data-testid="ua"> yet.' : `It shows ${JSON.stringify(ua)}; read the user-agent header of this request.`);
    }
  }
}
