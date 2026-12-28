const B = 'op-s3-assets';
const BODY = JSON.stringify({ theme: 'dark', version: 3 });

export async function setup(ctx) {
  await ctx.createBucket(B);
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const h = await ctx.head(B, 'config/app.json');
  if (!t.ok(h, 'config/app.json is in the bucket', 'There is no config/app.json in the bucket.')) return;
  t.equal(h.ContentType, 'application/json', 'ContentType is application/json', `Expected ContentType application/json, got ${ctx.show(h.ContentType)}.`);
  t.equal(h.CacheControl, 'no-cache', 'CacheControl is no-cache', `Expected CacheControl no-cache, got ${ctx.show(h.CacheControl)}.`);
  t.equal({ ...h.Metadata }, { uploadedby: 'api', env: 'dev' }, 'Metadata is uploadedby=api, env=dev', `Expected the metadata { uploadedby: 'api', env: 'dev' }, got ${ctx.show(h.Metadata)}.`);
  t.equal(await ctx.objectText(B, 'config/app.json'), BODY, 'The body is the JSON config');
  const r = run.value ?? {};
  t.ok(ctx.used('HeadObjectCommand') > 0, 'You read the metadata with HeadObject', 'Read the object back with HeadObjectCommand (it gives the metadata without the body).');
  t.ok(r.contentType === 'application/json' && r.size === h.ContentLength && r.metadata?.env === 'dev', 'It returns { contentType, size, metadata }', `Return { contentType, size, metadata } from HeadObject's ContentType, ContentLength and Metadata. Got ${ctx.show(r)}.`);
}
