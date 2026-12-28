// login sets an httpOnly session cookie and redirects (303); logout deletes it.
export default async function check(ctx, t) {
  const login = await ctx.postForm('/exercises/19-auth/login', { username: 'tester' });
  if (login.error) {
    t.fail('The login form posts to the Server Action', `Could not submit the form (${login.error}).`);
    return;
  }
  const setCookie = login.headers.get('set-cookie') ?? '';
  t.ok(/session=tester/.test(setCookie), 'Login sets the cookie session=tester', `Set-Cookie was ${JSON.stringify(setCookie)}. Set the cookie "session" to the trimmed username.`);
  t.ok(/httponly/i.test(setCookie), 'The session cookie is HttpOnly', 'Pass httpOnly: true in the cookie options, so browser JavaScript can\'t read it.');
  t.ok(/samesite=lax/i.test(setCookie), 'The session cookie is SameSite=Lax', 'Pass sameSite: "lax" in the options.');
  t.ok(login.status === 303 && ctx.loc(login).endsWith('/exercises/19-auth/account'), 'Login redirects to /account (303 from a Server Action)', `Got ${login.status} → "${ctx.loc(login)}". Call redirect() after setting the cookie.`);
  const empty = await ctx.postForm('/exercises/19-auth/login', { username: '  ' });
  t.ok(!/session=/.test(empty.headers?.get('set-cookie') ?? ''), 'An empty name sets no cookie', 'Trim the username and return early when it is empty.');
  const out = await ctx.postForm('/exercises/19-auth/account', {}, { cookie: 'session=tester' });
  if (out.error) {
    t.fail('The log out form posts to the Server Action', `Could not submit it (${out.error}).`);
    return;
  }
  const cleared = out.headers.get('set-cookie') ?? '';
  t.ok(/session=;|session=(""|);|Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(cleared), 'Logout deletes the session cookie', `Set-Cookie was ${JSON.stringify(cleared)}. Call delete with "session" on the awaited cookies.`);
  t.ok(out.status === 303 && ctx.loc(out).endsWith('/exercises/19-auth/login'), 'Logout redirects to /login', `Got ${out.status} → "${ctx.loc(out)}".`);
}
