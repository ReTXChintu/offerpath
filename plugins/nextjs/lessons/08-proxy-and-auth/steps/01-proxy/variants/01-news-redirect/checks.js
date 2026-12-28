// proxy.ts with other rules: /news redirects, x-section header.
export default async function check(ctx, t) {
  ctx.has('proxy.ts', [
    [/export\s+(default\s+)?function\s+proxy\b/, 'proxy.ts exports a proxy function', 'Keep the exported function named proxy.'],
  ]);
  const news = await ctx.get('/exercises/18-proxy/news');
  if (ctx.down(news)) return;
  t.ok([307, 308].includes(news.status) && ctx.loc(news).endsWith('/exercises/18-proxy/blog'), '/news is redirected to /blog by the proxy', `Got ${news.status} → "${ctx.loc(news)}". Return a NextResponse.redirect to the blog URL.`);
  const blog = await ctx.get('/exercises/18-proxy/blog');
  t.ok(blog.status === 200, '/blog still renders (200)', `Got ${blog.status}.`);
  t.equal(blog.headers.get('x-section'), 'blog', 'The /blog response has the header x-section: blog', `The header is ${JSON.stringify(blog.headers.get('x-section'))}. Set it on the response from NextResponse.next().`);
}
