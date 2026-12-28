// An optimistic auth gate in proxy.ts, with the matcher.
export default async function check(ctx, t) {
  ctx.has('proxy.ts', [
    [/\/exercises\/27-final\/admin\/:path\*/, 'The matcher includes /exercises/27-final/admin/:path*', 'Add the admin pattern to config.matcher, or the proxy never runs for it.'],
    [/cookies\.get\s*\(\s*["']role["']\s*\)/, 'It reads the role cookie', 'Read the cookie with request.cookies.get("role").'],
  ]);
  const anon = await ctx.get('/exercises/27-final/admin');
  if (ctx.down(anon)) return;
  t.ok([307, 308].includes(anon.status) && ctx.loc(anon).endsWith('/exercises/27-final/login'), '/admin without the cookie redirects to /login', `Got ${anon.status} → "${ctx.loc(anon)}".`);
  const user = await ctx.get('/exercises/27-final/admin', { cookie: 'role=user' });
  t.ok([307, 308].includes(user.status), '/admin with role=user is redirected too', `Got ${user.status}. Only the value "admin" may pass.`);
  const admin = await ctx.get('/exercises/27-final/admin', { cookie: 'role=admin' });
  t.ok(admin.status === 200 && admin.html.includes('Only admins can see this'), '/admin with role=admin shows the page', `Got ${admin.status}.`);
  const blog = await ctx.get('/exercises/18-proxy/old-blog');
  t.ok([307, 308].includes(blog.status) && ctx.loc(blog).endsWith('/exercises/18-proxy/blog'), "Lesson 8's redirect still works", `Got ${blog.status} → "${ctx.loc(blog)}". Keep the old-blog redirect.`);
}
