// Folders are routes: two new pages.
export default async function check(ctx, t) {
  for (const [url, text] of [
    ['/exercises/01-routing/about', 'About us'],
    ['/exercises/01-routing/about/team', 'Our team'],
  ]) {
    const r = await ctx.get(url);
    if (ctx.down(r)) return;
    t.ok(
      r.status === 200,
      `${url} answers 200`,
      r.status === 404
        ? `Got 404: Next.js found no page for this URL. The file must be page.tsx inside the folder named like the URL.`
        : `Got ${r.status}. Does the page file have a default export that returns JSX?`,
    );
    t.ok(new RegExp(`<h1[^>]*>${text}</h1>`).test(r.html), `${url} shows <h1>${text}</h1>`, `The page answered, but there is no h1 with the text "${text}".`);
  }
}
