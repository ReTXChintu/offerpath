const B = 'op-s3-reports';

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  if (!t.ok(await ctx.bucketExists(B), `The bucket ${B} exists`, `There is no bucket ${B}. Create it first.`)) return;
  t.equal(await ctx.keys(B, 'reports/'), ['reports/feb.csv', 'reports/jan.csv'], 'The two reports are in the bucket', 'reports/jan.csv and reports/feb.csv should both be in the bucket.');
  const h = await ctx.head(B, 'reports/jan.csv');
  t.ok(h?.ContentType?.startsWith('text/csv'), 'Content-Type is text/csv', `Set ContentType: 'text/csv'. Got ${ctx.show(h?.ContentType)}.`);
  t.ok(!(await ctx.head(B, 'tmp/draft.csv')), 'tmp/draft.csv was deleted', 'tmp/draft.csv is still there. Delete it.');
  const r = run.value ?? {};
  t.equal(Array.isArray(r.keys) ? [...r.keys].sort() : r.keys, ['reports/feb.csv', 'reports/jan.csv'], 'keys lists the reports', `Return { keys } from a ListObjectsV2 with the prefix reports/. Got ${ctx.show(r.keys)}.`);
  t.equal(r.feb, 'month,total\nfeb,250', 'feb is the text of reports/feb.csv', `Return { feb }: read the Body as a string. Got ${ctx.show(r.feb)}.`);
}
