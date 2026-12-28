// A page that reads the session cookie on the server and redirects without it.
export default async function check(ctx, t) {
  const anon = await ctx.get('/exercises/19-auth/account');
  if (ctx.down(anon)) return;
  t.ok(anon.status === 307 && ctx.loc(anon).endsWith('/exercises/19-auth/login'), 'Without a session, /account redirects to /login (307)', `Got ${anon.status} → "${ctx.loc(anon)}". Call redirect() when the cookie is missing.`);
  const me = await ctx.get('/exercises/19-auth/account', { cookie: 'session=tester' });
  t.ok(me.status === 200, 'With the cookie session=tester, /account answers 200', `Got ${me.status}.`);
  t.ok(/<h1[^>]*>Welcome, tester<\/h1>/.test(me.html), 'It shows <h1>Welcome, tester</h1>', 'Read the cookie value and render it in the heading.');
  const other = await ctx.get('/exercises/19-auth/account', { cookie: 'session=asha' });
  t.ok(/Welcome, asha/.test(other.html), 'Another session shows another name', 'Use the cookie\'s value, not a fixed name.');
  t.ok(/Log out/.test(me.html), 'The log out form is still there', 'Keep the form with the logout action under the heading.');
}
