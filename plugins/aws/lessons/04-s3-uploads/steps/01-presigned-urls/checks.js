const B = 'op-s3-uploads-files';
const KEY = 'uploads/user-7/report.txt';

export async function setup(ctx) {
  await ctx.createBucket(B);
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const text = await ctx.objectText(B, KEY);
  t.equal(text, 'quarterly numbers', 'The file is in S3 with the right text', `${KEY} should hold "quarterly numbers", got ${ctx.show(text)}.`);
  const h = await ctx.head(B, KEY);
  t.ok(h?.ContentType?.startsWith('text/plain'), 'Content-Type is text/plain', `Put ContentType in the signed command and send the same Content-Type header. Got ${ctx.show(h?.ContentType)}.`);
  const fetches = ctx.fetches();
  const put = fetches.find((f) => f.method === 'PUT');
  t.ok(put && /X-Amz-Signature=/.test(put.url) && put.url.includes('X-Amz-Expires=300'), 'The browser-style upload used a pre-signed PUT URL (300 s)', put ? `The PUT went to a URL without a 300-second signature: sign it with getSignedUrl and expiresIn 300.` : 'Upload with fetch and the PUT method to a URL from getSignedUrl, not with s3.send.');
  t.ok(fetches.some((f) => f.method === 'GET' && /X-Amz-Signature=/.test(f.url) && f.url.includes('X-Amz-Expires=60')), 'The download used a pre-signed GET URL (60 s)', 'Download with fetch from a pre-signed GetObject URL with expiresIn 60.');
  t.ok(!ctx.calls().some((c) => c.command === 'PutObjectCommand' && c.input?.Body !== undefined), 'The bytes did not go through the SDK', 'Don’t upload with s3.send and a Body: upload with fetch and the signed URL, like a browser.');
  const r = run.value ?? {};
  t.ok(r.uploadStatus === 200 && r.text === 'quarterly numbers', 'It returns { uploadStatus: 200, text }', `Return { uploadStatus, text }: the PUT response's status and the GET response's text. Got ${ctx.show(r)}.`);
}
