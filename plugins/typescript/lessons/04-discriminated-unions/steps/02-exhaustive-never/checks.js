const LINE = "type Status = 'draft' | 'published' | 'archived';";

export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  const mod = loadTs(ctx, t, ['statusLabel']);
  if (!mod) return;
  eq(t, [mod.statusLabel('draft'), mod.statusLabel('published'), mod.statusLabel('archived')], ['Draft', 'Live', 'Archived'], 'The three labels are right');
  const bad = attempt(() => mod.statusLabel('deleted'));
  t.ok(bad.error instanceof Error, 'A bad status from outside throws an Error', bad.error ? 'It threw, but not an Error object. Throw a new Error.' : `It returned ${show(bad.value)}. With assertNever, an unknown status should throw.`);
  const errors = await typeErrorsWith(ctx, LINE, "type Status = 'draft' | 'published' | 'archived' | 'deleted';");
  if (errors === null) t.fail('A new status breaks the build', `Keep this line exactly as it was: ${LINE}`);
  else t.ok(errors.length > 0, 'A new status breaks the build', "When the checks add 'deleted' to Status, your code still compiles. The default branch should pass the status to a function that takes never.");
  await typeTest(ctx, t, 'assertNever takes only never', `
// @ts-expect-error
assertNever('draft');
`);
}
