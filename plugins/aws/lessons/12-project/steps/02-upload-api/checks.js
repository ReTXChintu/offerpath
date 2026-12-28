const B = 'op-project-files';
const T = 'op-project-uploads';

export async function setup(ctx) {
  await ctx.createBucket(B);
  await ctx.createTable(T, 'fileId');
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['main', 'createUpload', 'completeUpload']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const fileId = run.value;
  const item = typeof fileId === 'string' ? await ctx.getItem(T, { fileId }) : undefined;
  if (!t.ok(item, 'There is an upload record for the returned fileId', `No record in ${T} for fileId ${ctx.show(fileId)}. Save it in createUpload.`)) return;
  t.ok(typeof item.key === 'string' && item.key.startsWith('avatars/user-9/') && item.key.includes(fileId), 'The server built the key: avatars/user-9/<fileId>-…', `The key should start with avatars/user-9/ and contain the fileId; got ${ctx.show(item.key)}.`);
  const head = item.key ? await ctx.head(B, item.key) : undefined;
  t.ok(head, 'The file is in S3', 'The file is not in S3. Return a pre-signed PUT URL for the key, so the fetch can upload it.');
  t.equal(head?.ContentType, 'image/png', 'Its Content-Type is image/png', `Expected image/png, got ${ctx.show(head?.ContentType)}. Put the content type in the signed command.`);
  t.equal(item.status, 'UPLOADED', 'The status is UPLOADED', `Expected the status UPLOADED after completeUpload, got ${ctx.show(item.status)}.`);
  t.equal(item.size, 'fake-png-bytes'.length, 'size comes from HeadObject', `Expected size ${'fake-png-bytes'.length} (the ContentLength), got ${ctx.show(item.size)}.`);
  let refused = false;
  try {
    await mod.createUpload('user-9', 'evil.html', 'text/html');
  } catch {
    refused = true;
  }
  t.ok(refused, 'A text/html upload is refused', 'createUpload("user-9", "evil.html", "text/html") should throw: allow only image types.');
  const missing = await ctx.safe(async () => {
    const { fileId: id } = await mod.createUpload('user-9', 'never.png', 'image/png');
    try {
      await mod.completeUpload(id);
      return 'no error';
    } catch (err) {
      return err.message;
    }
  });
  t.equal(missing, 'not uploaded', 'Completing a file that was never uploaded throws "not uploaded"', `completeUpload should throw new Error('not uploaded') when the file is missing; got ${ctx.show(missing)}.`);
}
