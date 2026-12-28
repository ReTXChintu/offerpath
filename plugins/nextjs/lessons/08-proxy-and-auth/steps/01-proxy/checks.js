// proxy.ts: a redirect and a response header, before the pages run.
export default async function check(ctx, t) {
  ctx.has('proxy.ts', [
    [/export\s+(default\s+)?function\s+proxy\b/, 'proxy.ts exports a proxy function', 'Keep the exported function named proxy (Next 16 renamed middleware to proxy).'],
  ]);
  const old = await ctx.get('/exercises/18-proxy/old-blog');
  if (ctx.down(old)) return;
  t.ok([307, 308].includes(old.status) && ctx.loc(old).endsWith('/exercises/18-proxy/blog'), '/old-blog is redirected to /blog by the proxy', `Got ${old.status} → "${ctx.loc(old)}". Return a NextResponse.redirect to the blog URL.`);
  const blog = await ctx.get('/exercises/18-proxy/blog');
  t.ok(blog.status === 200, '/blog still renders (200)', `Got ${blog.status}. For other paths, continue with NextResponse.next().`);
  t.equal(blog.headers.get('x-playground'), 'proxy-was-here', 'The /blog response has the header x-playground: proxy-was-here', `The header is ${JSON.stringify(blog.headers.get('x-playground'))}. Set it on the response from NextResponse.next() and return that response.`);
  const other = await ctx.get('/exercises/01-routing');
  t.ok(other.headers.get('x-playground') === null, 'Pages outside /exercises/18-proxy get no header', 'Only paths under /exercises/18-proxy should get the header.');
}
