import { DefaultAzureCredential } from '@azure/identity';
import { BlobServiceClient } from '@azure/storage-blob';

export default async function check(ctx, t) {
  const mod = await ctx.load(['shareLink']);
  if (!mod) return;
  const cloud = await ctx.cloud();
  await cloud.storage.put('contracts', 'asha/lease 1.txt', 'the lease');
  await cloud.storage.put('contracts', 'bilal/lease.txt', 'not yours');
  const api = cloud.identity('api');
  cloud.assign(api, 'Storage Blob Data Contributor', cloud.scope.container('contracts'));
  cloud.assign(api, 'Storage Blob Delegator', cloud.scope.account);
  cloud.runAs(api);
  const blobs = new BlobServiceClient(cloud.url.blob, new DefaultAzureCredential());
  const r = await ctx.attempt(() => mod.shareLink(blobs, 'contracts', 'asha/lease 1.txt', 10));
  if (!ctx.finished(t, r, 'It makes a link')) return;
  let link;
  try {
    link = new URL(r.value);
  } catch {
    return t.fail('It makes a link', `It returned ${ctx.show(r.value)}, which is not an address.`);
  }
  const get = (url, init) => fetch(url, init).then(async (x) => ({ status: x.status, text: await x.text() }), (e) => ({ status: String(e.cause?.message ?? e.message) }));
  const read = await get(link);
  t.equal(read, { status: 200, text: 'the lease' }, 'Anybody with the link can read the file',
    read.status === 401 ? 'Azure answered 401: the address has no signature.' : `Azure answered ${read.status}. ${/<Message>([^<\n]*)/.exec(read.text ?? '')?.[1] ?? ''}`);
  if (read.status !== 200) return;
  const q = link.searchParams;
  const mins = (Date.parse(q.get('se')) - Date.now()) / 60_000;
  t.ok(mins > 8.5 && mins < 11.5, 'It ends after 10 minutes', `It ends ${mins.toFixed(0)} minutes from now.`);
  const put = await get(link, { method: 'PUT', body: 'x', headers: { 'x-ms-blob-type': 'BlockBlob' } });
  const del = await get(link, { method: 'DELETE' });
  t.equal([put.status, del.status], [403, 403], 'The link can’t change or delete the file', `Writing answered ${put.status} and deleting ${del.status}. Reading is the only permission it needs.`);
  const other = new URL(link);
  other.pathname = other.pathname.replace(/asha.*$/, 'bilal/lease.txt');
  t.equal((await get(other)).status, 403, 'It opens no other file', 'With the same signature somebody can read bilal/lease.txt: it was made for the whole container.');
  const st = q.get('st');
  t.ok(!st || Date.parse(st) < Date.now() - 30_000, 'It works also when clocks differ a little', 'The link starts exactly now. On a server whose clock is behind, that is the future, and the customer gets a 403.');
}
