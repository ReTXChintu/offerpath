export default async function check(ctx, t) {
  const { createAppRouter, afterLogin, useSession } = await ctx.load('createAppRouter', 'afterLogin', 'useSession');
  const pinia = ctx.pinia();
  const session = useSession();
  const router = createAppRouter(ctx.router.createMemoryHistory());
  const view = await ctx.app(router, '/', { plugins: [pinia] });
  const at = () => [router.currentRoute.value.path, router.currentRoute.value.query.back ?? null];
  t.equal([...at(), view.text('h1')], ['/', null, 'Jobs'], 'The start page is open to everybody');
  await view.go('/settings/profile?tab=photo');
  t.equal(at(), ['/login', '/settings/profile?tab=photo'], 'A visitor who wants the profile is sent to the login, with the way back', `The address is ${view.url()}.`);
  session.user = 'Asha';
  await afterLogin(router);
  await ctx.settle();
  t.equal(view.url(), '/settings/profile?tab=photo', 'After the login the wanted page opens');
  await view.go('/settings');
  t.equal(view.text('h1'), 'Settings', 'A user can open the settings');
  await view.go('/login');
  t.equal(view.url(), '/', 'A user has no business on the login page');

  for (const [back, what] of [
    ['https://evil.example/', 'another site'],
    ['//evil.example/', 'another site without https:'],
    [undefined, 'nothing'],
  ]) {
    session.user = null;
    await view.go({ path: '/login', query: back ? { back } : {} });
    session.user = 'Asha';
    const { error } = await ctx.attempt(() => afterLogin(router));
    await ctx.settle();
    t.ok(!error && view.url() === '/', `With ${what} in back it goes to the start page`, error ? ctx.describe(error) : `The address is ${view.url()}.`);
  }
}
