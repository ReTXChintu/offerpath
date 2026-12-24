export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  t.ok(uses(ctx.source, /\bsatisfies\b/), 'routes uses satisfies', 'Replace the annotation with satisfies.');
  const mod = loadTs(ctx, t, ['protectedPaths']);
  if (!mod) return;
  eq(t, mod.protectedPaths(), ['/settings', '/billing'], 'protectedPaths() lists the routes that need a login');
  await typeTest(ctx, t, 'Route names are known', `
const __n: RouteName = 'home';
const __p: string = routes.settings.path;
// @ts-expect-error
const __bad: RouteName = 'nope';
// @ts-expect-error
routes.nope;
`, 'With satisfies, routes keeps its exact keys.');
  const broken = await typeErrorsWith(ctx, "home: { path: '/', auth: false }", "home: { path: '/', auth: 'no' }");
  if (broken === null) t.fail('Each route is still checked', "Keep the home route as it was: home: { path: '/', auth: false }");
  else t.ok(broken.length > 0, 'Each route is still checked', 'A route with a wrong field type should still be an error. Check routes against Record<string, Route>.');
}
