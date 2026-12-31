import { DefaultAzureCredential } from '@azure/identity';
import { BlobServiceClient } from '@azure/storage-blob';
import { QueueClient } from '@azure/storage-queue';

export default async function check(ctx, t) {
  const mod = await ctx.load(['roleAssignments']);
  if (!mod) return;
  const cloud = await ctx.cloud();
  const s = cloud.storage;
  await s.put('uploads', 'a.txt', 'one two');
  await s.put('salaries', 'all.csv', 'secret');
  await s.container('results');
  await (await s.queue('jobs')).sendMessage('a.txt');
  const { subscription, group, account, container, queue } = cloud.scope;
  const list = mod.roleAssignments({ subscription, group, account, container, queue });
  if (!Array.isArray(list) || list.some((a) => typeof a?.role !== 'string' || typeof a?.scope !== 'string'))
    return t.fail('It returns a list of { role, scope }', `It returned ${ctx.show(list)}.`);
  const unknown = list.find((a) => !cloud.roles.includes(a.role));
  if (unknown) return t.fail('Every role exists', `There is no role "${unknown.role}" in this lab. Write its name as in the table, such as "Storage Blob Data Reader".`);

  const worker = cloud.identity('worker');
  for (const a of list) cloud.assign(worker, a.role, a.scope);
  cloud.runAs(worker);
  const credential = new DefaultAzureCredential();
  const blobs = new BlobServiceClient(cloud.url.blob, credential);
  const jobs = new QueueClient(`${cloud.url.queue}/jobs`, credential);
  const works = async (label, fn) => {
    const r = await ctx.attempt(fn);
    t.ok(!r.error, label, r.error && (r.error.statusCode === 403 ? 'Azure answered 403: no role assignment allows this.' : ctx.describe(r.error)));
  };
  await works('The worker takes a message from jobs and deletes it', async () => {
    const [m] = (await jobs.receiveMessages()).receivedMessageItems;
    await jobs.deleteMessage(m.messageId, m.popReceipt);
  });
  await works('It reads a file in uploads', () => blobs.getContainerClient('uploads').getBlobClient('a.txt').downloadToBuffer());
  await works('It writes a file to results', () => blobs.getContainerClient('results').getBlockBlobClient('a.json').upload('{}', 2));

  const can = (what, where) => cloud.allows(worker, what, where);
  t.ok(!can('writeBlob', container('uploads')) && !can('deleteBlob', container('uploads')), 'It can’t change or delete uploads', 'A bug in the worker could now destroy the customers’ files. It only reads them.');
  t.ok(!can('readBlob', container('salaries')), 'It can’t read other containers', 'It can read the container "salaries". Which scope lets it in?');
  t.ok(!can('addMessage', queue('jobs')), 'It can’t send messages to jobs', 'This role also sends messages. There is one that only takes and deletes them.');
  t.ok(!can('takeMessage', queue('payments')), 'It can’t touch other queues', 'It can take messages from the queue "payments". Which scope lets it in?');
  t.ok(!can('ownBlob', container('results')), 'It can’t change who may access results', 'Owner of the data is more than a writer needs.');
  t.ok(!list.some((a) => ['Owner', 'Contributor', 'Reader'].includes(a.role)), 'No role for managing resources', 'Owner, Contributor and Reader are about the resources themselves. They let the worker delete or list whole storage accounts, and still not read a blob.');
}
