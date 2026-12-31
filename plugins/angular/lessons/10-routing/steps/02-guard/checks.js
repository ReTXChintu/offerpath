export default async function check(ctx, t) {
  const { routes, Account } = await ctx.load('routes', 'Account', 'loggedInGuard');
  const view = await ctx.app(routes, '/');
  const { NavigationStart } = ctx.ng.router;
  const starts = [];
  view.router.events.subscribe((e) => e instanceof NavigationStart && starts.push(e.url));
  await view.go('/applications?status=open');
  t.equal(view.text('h1'), 'Log in', 'Without a login the user gets to the login page', `The page shows "${view.text('h1')}".`);
  const { queryParams } = view.router.parseUrl(view.url());
  t.equal(queryParams.returnUrl, '/applications?status=open', 'The login page knows the wanted address, query included', `The address is ${view.url()}.`);
  if (!view.el('button')) return;
  await view.click('button');
  t.equal([view.url(), view.text('h1')], ['/applications?status=open', 'My applications'], 'After the login the user is back there');
  await view.go('/');
  t.equal(view.text('h1'), 'Welcome', 'The start page is open to everybody');
  await view.go('/applications');
  t.equal(view.text('h1'), 'My applications', 'Logged in, the page opens directly');
  ctx.inject(Account).loggedIn.set(false);
}
