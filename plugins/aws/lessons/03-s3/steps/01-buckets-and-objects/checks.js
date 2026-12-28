const B = 'op-s3-notes';

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  if (!t.ok(await ctx.bucketExists(B), `The bucket ${B} exists`, `There is no bucket ${B}. Create it first with CreateBucketCommand.`)) return;
  const a = await ctx.objectText(B, 'notes/a.txt');
  const b = await ctx.objectText(B, 'notes/b.txt');
  t.ok(a === 'A' && b === 'B', 'notes/a.txt is "A" and notes/b.txt is "B"', `Expected notes/a.txt = "A" and notes/b.txt = "B", got ${ctx.show(a)} and ${ctx.show(b)}.`);
  const h = await ctx.head(B, 'notes/a.txt');
  t.ok(h?.ContentType?.startsWith('text/plain'), 'Content-Type is text/plain', `Set ContentType: 'text/plain' on each PutObject. Got ${ctx.show(h?.ContentType)}.`);
  t.ok(ctx.used('GetObjectCommand') > 0 && ctx.logs().some((l) => l.includes('Hello S3')), 'You read hello.txt and logged its text', 'Read hello.txt with GetObjectCommand, turn its Body into a string, and console.log it before you delete it.');
  t.ok(!(await ctx.head(B, 'hello.txt')), 'hello.txt was deleted', 'hello.txt is still there. Delete it with DeleteObjectCommand.');
  const r = Array.isArray(run.value) ? [...run.value].sort() : run.value;
  t.equal(r, ['notes/a.txt', 'notes/b.txt'], 'It returns the two keys under notes/', `Return the keys under notes/ from ListObjectsV2. Got ${ctx.show(run.value)}.`);
}
