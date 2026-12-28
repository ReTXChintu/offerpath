// permanentRedirect (308) and redirect (307) from Server Components.
export default async function check(ctx, t) {
  const old = await ctx.get('/exercises/11-redirects/old-page');
  if (ctx.down(old)) return;
  t.ok(old.status === 308, '/old-page answers 308 (permanent)', old.status === 307 ? 'Got 307, a temporary redirect. This URL moved for good: use permanentRedirect().' : `Got ${old.status}. Use permanentRedirect() from next/navigation.`);
  t.ok(ctx.loc(old).endsWith('/exercises/11-redirects/new-page'), '/old-page points to /new-page', `The Location header is "${ctx.loc(old)}".`);
  const dash = await ctx.get('/exercises/11-redirects/dashboard');
  t.ok(dash.status === 307, '/dashboard without ?user answers 307 (temporary)', dash.status === 308 ? 'Got 308, a permanent redirect. Logging in is temporary: use redirect().' : `Got ${dash.status}. Call redirect() when there is no user.`);
  t.ok(ctx.loc(dash).endsWith('/exercises/11-redirects/login'), '/dashboard points to /login', `The Location header is "${ctx.loc(dash)}".`);
  const user = await ctx.get('/exercises/11-redirects/dashboard?user=asha');
  t.ok(user.status === 200 && /<h1[^>]*>Hello, asha<\/h1>/.test(user.html), '/dashboard?user=asha shows "Hello, asha"', `Got ${user.status}. With a user, render <h1>Hello, {user}</h1>.`);
}
