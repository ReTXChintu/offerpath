const B = 'op-s3-uploads-exports';
const KEY = 'exports/2026-12.csv';

export async function setup(ctx) {
  await ctx.createBucket(B);
  await ctx.putObject(B, KEY, 'id,total\n1,10\n2,20\n3,30\n4,40\n', 'text/csv');
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const r = run.value ?? {};
  t.ok(typeof r.url === 'string' && /X-Amz-Signature=/.test(r.url) && r.url.includes(KEY), 'url is a pre-signed URL for the export', `Return { url } from getSignedUrl with a GetObject command for ${KEY}. Got ${ctx.show(r.url)}.`);
  t.ok(typeof r.url === 'string' && r.url.includes('X-Amz-Expires=120'), 'It is valid for 120 seconds', 'Set expiresIn to 120 (seconds) in the options of getSignedUrl.');
  t.ok(ctx.fetches().some((f) => f.method === 'GET' && /X-Amz-Signature=/.test(f.url)), 'You downloaded it with fetch', 'Download the file with fetch and the signed URL, like the customer’s browser.');
  t.equal(r.status, 200, 'status is 200');
  t.equal(r.rows, 4, 'rows is 4 (the header is not counted)', `Expected 4 data rows, got ${ctx.show(r.rows)}. Skip the header and empty lines.`);
}
