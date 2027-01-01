export default async function check(ctx, t) {
  const { createAppRouter } = await ctx.load('createAppRouter');
  const loaded = () => ctx.logs().some((l) => l.includes('Salaries.vue was loaded'));
  const view = await ctx.app(createAppRouter(ctx.router.createMemoryHistory()), '/');
  t.equal(view.text('h1'), 'Jobs', 'The start page opens');
  t.ok(!loaded(), 'Salaries.vue is not loaded with it', 'The file was loaded with the first page. Is there still an ordinary import of it?');
  await view.go('/salaries');
  await ctx.until(() => view.text('h1') === 'Salaries');
  t.equal([view.url(), view.text('h1')], ['/salaries', 'Salaries'], 'The visit opens it');
  t.ok(loaded(), 'And loads its file');
  await view.go('/no/such/page');
  t.equal([view.url(), view.text('h1')], ['/no/such/page', 'Not found'], 'An unknown address shows Not found', `The page shows "${view.text('h1')}".`);
  await view.go('/broken');
  await ctx.until(() => view.url() === '/offline', 1000);
  t.equal([view.url(), view.text('h1')], ['/offline', 'You are offline'], 'A page that can’t be loaded leads to /offline', `The address is ${view.url()}, the page shows "${view.text('h1')}".`);
  ctx.errors();
  await view.go('/');
  t.equal(view.text('h1'), 'Jobs', 'And the app still works');
}
