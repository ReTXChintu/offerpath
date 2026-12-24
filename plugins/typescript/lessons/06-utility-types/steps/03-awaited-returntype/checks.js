export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  t.ok(!uses(ctx.source, /type\s+Profile\s*=\s*\{/), 'Profile is derived, not written by hand', 'Build Profile from loadProfile with utility types, so it follows the function.');
  const mod = loadTs(ctx, t, ['loadProfile', 'skillCount']);
  if (!mod) return;
  const profile = await mod.loadProfile(7);
  eq(t, mod.skillCount(profile), 2, 'skillCount of the loaded profile is 2');
  await typeTest(ctx, t, 'Profile is the resolved object', `
const __p: Profile = { id: 1, name: 'A', skills: [] };
// @ts-expect-error
const __q: Profile = { id: 1, name: 'A' };
`);
}
