import { createHash } from 'node:crypto';

export default async function check(ctx, t) {
  const cloud = await ctx.cloud();
  const s = cloud.storage;
  await s.container('uploads');
  await s.queue('jobs');
  const app = cloud.identity('id-files-dev', { user: true });
  const { container, queue } = cloud.scope;
  cloud.assign(app, 'Storage Blob Data Contributor', container('uploads'));
  cloud.assign(app, 'Storage Queue Data Message Sender', queue('jobs'));
  cloud.runAs(app);
  Object.assign(process.env, { AZURE_CLIENT_ID: app.clientId, FILES_BLOB_URL: `${cloud.url.blob}/`, FILES_QUEUE_URL: `${cloud.url.queue}/`, FILES_TABLE_URL: `${cloud.url.table}/` });
  const host = ctx.functions(s);
  if (!(await ctx.load([]))) return;
  const post = (query, body, more = {}) => host.http('POST', `/api/files${query}`, { body, key: host.key, ...more });
  const said = (r) => (r.error ? `The handler threw: ${ctx.describe(r.error)}` : `It answered ${r.status} ${r.body.slice(0, 160)}`);
  const text = 'नमस्ते, three words\n';
  const id = createHash('sha256').update(text).digest('hex').slice(0, 16);

  const r = await post('?name=hello.txt', text);
  if (!t.equal(r.status, 202, 'An upload is answered with 202', said(r))) return;
  t.equal(r.json, { id, status: `/api/files/${id}` }, 'With the id from the content and the address of the status');
  t.equal(await s.text('uploads', `${id}.txt`), text, 'The blob uploads/<id>.txt holds the file, byte for byte');
  const peek = async () => (await s.queues.getQueueClient('jobs').peekMessages({ numberOfMessages: 32 })).peekedMessageItems.map((m) => m.messageText);
  const [raw] = await peek();
  let message;
  try {
    message = JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
  } catch {
    /* said below */
  }
  t.equal(message, { id, name: 'hello.txt' }, 'The queue has the message { id, name } in Base64', raw === undefined ? 'There is no message in jobs.' : `The text of the message is ${ctx.show(raw)}.`);
  const writes = cloud.requests.filter((x) => x.status < 300 && x.method !== 'GET' && x.method !== 'HEAD').map((x) => x.service);
  t.ok(writes.indexOf('queue') > writes.lastIndexOf('blob'), 'First the blob, then the message', 'The message was sent before the file was stored, so the function may look for a file that isn’t there.');
  t.ok(host.key && (await post('?name=x', 'x', { key: undefined })).status === 401, 'It needs the function key');

  const again = await post('?name=copy.txt', text);
  t.ok(again.json?.id === id && (await s.names('uploads')).length === 1, 'The same file again has the same id and makes no second blob');
  const before = [(await s.names('uploads')).length, await s.count('jobs')];
  const bad = [await post('', text), await post('?name=empty.txt', '')];
  t.equal(bad.map((x) => [x.status, Boolean(x.json?.error)]), [[400, true], [400, true]], 'Without a name, or without content, it answers 400 with an error', `They were answered with ${bad.map((x) => x.status).join(' and ')}.`);
  t.equal([(await s.names('uploads')).length, await s.count('jobs')], before, 'And stores nothing');

  // The right to send is gone: a 202 would be a lie.
  cloud.unassignAll();
  cloud.assign(app, 'Storage Blob Data Contributor', container('uploads'));
  const broken = await post('?name=other.txt', 'another file');
  t.ok(broken.status >= 500, 'When the message can’t be sent, the answer is not 202', `It answered ${broken.status}, and nobody will ever process this file.`);
}
