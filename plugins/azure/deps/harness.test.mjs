// Tests for the Azure plugin's harness: the models on their own, and real checks
// through the real Node helper, pack and Azurite, as the desktop runs them:
//
//   node scripts/playgrounds/build-packs.mjs azure --install
//   node --test plugins/azure/deps/harness.test.mjs
//
// (In deps/, so the app doesn't ship it with the plugin's files.)
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

import { compileBicep, secretsIn } from '../harness/bicep.mjs';
import { ROLES, storageOperation } from '../harness/cloud.mjs';
import { createClock } from '../harness/clock.mjs';
import { createCosmos } from '../harness/cosmos.mjs';
import { runKql } from '../harness/kql.mjs';
import { createServiceBus } from '../harness/servicebus.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');

/** The pinned Node build-packs.mjs downloaded, else this one. */
function pinnedNode() {
  const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
  const platform = `${process.platform}-${process.arch}`;
  const build = pin.builds[platform];
  const bin = build && join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${platform}`, build.binary);
  return bin && existsSync(bin) ? bin : process.execPath;
}

/** The environment the desktop gives the helper (`minimal_env` in crates/offerpath-playgrounds/src/helper.rs): no TEMP, no home. */
const desktopEnv = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => ['PATH', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT', 'LANG'].includes(k.toUpperCase())),
);
// On Windows, Node fills these in from its own environment when they are missing: empty is as good as not set.
if (process.platform === 'win32') for (const k of ['TEMP', 'TMP', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'USERNAME', 'USERDOMAIN']) desktopEnv[k] = '';

it('has the same clock as the Microservices plugin', () => {
  const body = (id) => readFileSync(join(repo, 'plugins', id, 'harness', 'clock.mjs'), 'utf8').replace(/\r\n/g, '\n').split('\n').slice(1).join('\n');
  assert.equal(body('azure'), body('microservices'));
});

describe('Service Bus', () => {
  const make = (options) => {
    const clock = createClock();
    const bus = createServiceBus(clock);
    bus.queue('q', options);
    return { clock, bus, client: bus.client() };
  };
  const code = (c) => (e) => e.code === c;

  it('completes, abandons to the same place, and dead-letters after the delivery limit', async () => {
    const { bus, client } = make({ maxDeliveryCount: 2 });
    await client.createSender('q').sendMessages([{ body: 1, messageId: 'a' }, { body: 2, messageId: 'b' }]);
    const r = client.createReceiver('q');
    const [a] = await r.receiveMessages(1);
    await r.abandonMessage(a);
    const [again] = await r.receiveMessages(1);
    assert.deepEqual([again.messageId, again.deliveryCount], ['a', 1]);
    await r.abandonMessage(again);
    assert.equal(bus.state('q').dead[0].deadLetterReason, 'MaxDeliveryCountExceeded');
    const [b] = await r.receiveMessages(1);
    await r.completeMessage(b);
    await assert.rejects(r.completeMessage(b), code('MessageLockLost'));
    assert.equal(bus.state('q').active.length, 0);
  });
  it('gives a message back when its lock runs out, and refuses the late complete', async () => {
    const { clock, client } = make({ lockDurationMs: 30_000 });
    await client.createSender('q').sendMessages({ body: 1 });
    const r = client.createReceiver('q', { maxAutoLockRenewalDurationInMs: 0 });
    const [m] = await r.receiveMessages(1);
    await clock.advance(20_000);
    await r.renewMessageLock(m);
    await clock.advance(25_000);
    await clock.advance(6_000);
    await assert.rejects(r.completeMessage(m), code('MessageLockLost'));
    assert.equal((await r.receiveMessages(1)).length, 1);
  });
  it('waits for a message, and gives up after maxWaitTimeInMs', async () => {
    const { clock, client } = make();
    const got = client.createReceiver('q').receiveMessages(5, { maxWaitTimeInMs: 1000 });
    assert.deepEqual(await clock.until(got), { value: [], elapsed: 1000 });
    const later = client.createReceiver('q').receiveMessages(5);
    await client.createSender('q').scheduleMessages({ body: 'x' }, new Date(clock.now() + 5000));
    const r = await clock.until(later);
    assert.deepEqual([r.value[0].body, r.elapsed], ['x', 5000]);
  });
  it('subscribe completes on success and abandons on a throw, and reports it', async () => {
    const { clock, bus, client } = make({ maxDeliveryCount: 3 });
    const errors = [];
    const seen = [];
    client.createReceiver('q').subscribe({
      processMessage: async (m) => {
        seen.push(m.body);
        if (m.body === 'bad') throw new Error('no');
      },
      processError: async (e) => errors.push(e.errorSource),
    });
    await client.createSender('q').sendMessages([{ body: 'ok' }, { body: 'bad' }]);
    await clock.run();
    assert.deepEqual(seen, ['ok', 'bad', 'bad', 'bad']);
    assert.equal(errors.length, 3);
    assert.equal(bus.state('q').dead.length, 1);
  });
  it('keeps sessions in order, one receiver each, and frees them on close', async () => {
    const { client } = make({ requiresSession: true });
    const s = client.createSender('q');
    await assert.rejects(s.sendMessages({ body: 1 }), code('InvalidOperationError'));
    await s.sendMessages([{ body: 1, sessionId: 'a' }, { body: 2, sessionId: 'b' }, { body: 3, sessionId: 'a' }]);
    const one = await client.acceptNextSession('q');
    const two = await client.acceptNextSession('q');
    assert.deepEqual([one.sessionId, two.sessionId], ['a', 'b']);
    await assert.rejects(client.acceptSession('q', 'a'), code('SessionCannotBeLocked'));
    assert.deepEqual((await one.receiveMessages(5)).map((m) => m.body), [1, 3]);
    await one.close();
    assert.equal((await (await client.acceptSession('q', 'a')).receiveMessages(5)).length, 2);
    assert.throws(() => client.createReceiver('q'), code('InvalidOperationError'));
  });
  it('drops duplicates in the window, defers, and reads the dead-letter queue', async () => {
    const { bus, client } = make({ duplicateWindowMs: 60_000 });
    const s = client.createSender('q');
    await s.sendMessages({ body: 1, messageId: 'x' });
    await s.sendMessages({ body: 1, messageId: 'x' });
    assert.equal(bus.state('q').active.length, 1);
    const r = client.createReceiver('q');
    const [m] = await r.receiveMessages(1);
    await r.deferMessage(m);
    const [d] = await r.receiveDeferredMessages(m.sequenceNumber);
    await r.deadLetterMessage(d, { deadLetterReason: 'Invalid', deadLetterErrorDescription: 'no total' });
    const [dead] = await client.createReceiver('q', { subQueueType: 'deadLetter' }).receiveMessages(1);
    assert.deepEqual([dead.deadLetterReason, dead.deadLetterErrorDescription], ['Invalid', 'no total']);
    await assert.rejects(client.createSender('nope').sendMessages({ body: 1 }), code('MessagingEntityNotFound'));
  });
  it('gives messages of a crashed client back after the lock', async () => {
    const { clock, bus, client } = make();
    await client.createSender('q').sendMessages({ body: 1 });
    await client.createReceiver('q').receiveMessages(1);
    client.crash();
    assert.equal(bus.state('q').active.length, 0);
    await clock.advance(60_000);
    assert.equal(bus.state('q').active.length, 1);
  });
});

describe('Cosmos DB', () => {
  const make = async (options) => {
    const c = createCosmos().container('orders', { partitionKey: '/customerId', partitions: 4, ...options });
    for (let i = 0; i < 40; i++) await c.items.create({ id: `o-${i}`, customerId: `c-${i % 8}`, total: i, at: `2026-01-${String(i + 1).padStart(2, '0')}` });
    c.lab.clearLog();
    return c;
  };
  it('reads a point for 1 RU, and answers 404 without throwing', async () => {
    const c = await make();
    const r = await c.item('o-9', 'c-1').read();
    assert.deepEqual([r.resource.total, r.requestCharge, r.statusCode], [9, 1, 200]);
    const none = await c.item('o-9', 'c-2').read();
    assert.deepEqual([none.resource, none.statusCode], [undefined, 404]);
  });
  it('queries one partition when the key is pinned, else all of them', async () => {
    const c = await make();
    const q = { query: 'SELECT c.id, c.total FROM c WHERE c.customerId = @c AND c.total > 10 ORDER BY c.total DESC OFFSET 0 LIMIT 2', parameters: [{ name: '@c', value: 'c-1' }] };
    const one = await c.items.query(q).fetchAll();
    assert.deepEqual(one.resources, [{ id: 'o-33', total: 33 }, { id: 'o-25', total: 25 }]);
    const all = await c.items.query('SELECT VALUE COUNT(1) FROM c WHERE c.total >= 30').fetchAll();
    assert.deepEqual(all.resources, [10]);
    assert.deepEqual(c.lab.log.map((l) => l.partitions.length), [1, 4]);
    assert.ok(all.requestCharge > one.requestCharge);
    const byOption = await c.items.query('SELECT * FROM c WHERE STARTSWITH(c.at, "2026-01-0")', { partitionKey: 'c-1' }).fetchAll();
    assert.deepEqual(byOption.resources.map((r) => r.id), ['o-1']);
  });
  it('pages with a continuation token', async () => {
    const c = await make();
    const first = await c.items.query('SELECT * FROM c ORDER BY c.total', { maxItemCount: 15 }).fetchNext();
    assert.deepEqual([first.resources.length, first.hasMoreResults], [15, true]);
    const next = await c.items.query('SELECT * FROM c ORDER BY c.total', { maxItemCount: 15, continuationToken: first.continuationToken }).fetchNext();
    assert.equal(next.resources[0].total, 15);
  });
  it('refuses a second create, a stale etag and a new partition key', async () => {
    const c = await make();
    await assert.rejects(c.items.create({ id: 'o-1', customerId: 'c-1' }), (e) => e.code === 409);
    const { resource } = await c.item('o-1', 'c-1').read();
    await c.item('o-1', 'c-1').patch([{ op: 'incr', path: '/total', value: 5 }]);
    await assert.rejects(c.item('o-1', 'c-1').replace(resource, { accessCondition: { type: 'IfMatch', condition: resource._etag } }), (e) => e.code === 412);
    await assert.rejects(c.item('o-1', 'c-1').replace({ ...resource, customerId: 'x' }), (e) => e.code === 400);
    assert.equal((await c.item('o-1', 'c-1').read()).resource.total, 6);
  });
  it('answers 429 when one partition has used its share, though the others are idle', async () => {
    const clock = createClock();
    const c = createCosmos({ now: clock.now, sleep: clock.sleep }).container('x', { partitionKey: '/k', partitions: 4, throughput: 400, retries: 0 });
    let refused = 0;
    for (let i = 0; i < 40; i++) await c.items.create({ id: `${i}`, k: 'hot' }).catch((e) => (e.code === 429 ? refused++ : assert.fail(e)));
    assert.equal(refused, 40 - 19);
    const patient = createCosmos({ now: clock.now, sleep: clock.sleep }).container('x', { partitionKey: '/k', partitions: 4, throughput: 400 });
    const work = (async () => {
      for (let i = 0; i < 40; i++) await patient.items.create({ id: `${i}`, k: 'hot' });
    })();
    assert.ok((await clock.until(work)).elapsed >= 1000);
  });
  it('says what is wrong with a query', async () => {
    const c = await make();
    for (const [q, re] of [['SELECT * FROM c WHERE c.id = @x', /@x/], ['SELECT * WHERE c.id', /FROM/], ['SELECT * FROM c WHERE d.id = 1', /'d'/], ['SELEC * FROM c', /SELECT/]])
      assert.throws(() => c.items.query(q), (e) => e.code === 400 && re.test(e.message), q);
  });
});

describe('KQL', () => {
  const now = Date.parse('2026-01-05T12:00:00Z');
  const at = (min) => new Date(now - min * 60_000).toISOString();
  const requests = [
    { timestamp: at(5), name: 'GET /a', success: true, duration: 10, resultCode: '200', operation_Id: '1', itemCount: 5, customDimensions: { tenant: 'x' } },
    { timestamp: at(6), name: 'GET /a', success: false, duration: 90, resultCode: '500', operation_Id: '2', itemCount: 1, customDimensions: { tenant: 'y' } },
    { timestamp: at(20), name: 'POST /b', success: false, duration: 40, resultCode: '503', operation_Id: '3', itemCount: 1, customDimensions: {} },
    { timestamp: at(300), name: 'POST /b', success: true, duration: 20, resultCode: '200', operation_Id: '4', itemCount: 1, customDimensions: {} },
  ];
  const exceptions = [{ timestamp: at(6), type: 'TypeError', operation_Id: '2' }, { timestamp: at(6), type: 'RestError', operation_Id: '2' }];
  const run = (q) => runKql(q, { requests, exceptions }, { now });

  it('filters, groups and sorts', () => {
    assert.deepEqual(run('requests\n| where timestamp > ago(1h) and success == false // failed\n| summarize n = count(), slow = max(duration) by name\n| order by slow desc'), [
      { name: 'GET /a', n: 1, slow: 90 },
      { name: 'POST /b', n: 1, slow: 40 },
    ]);
    assert.deepEqual(run('requests | summarize count(), sum(itemCount), percentile(duration, 95), rate = round(100.0 * countif(success == false) / count(), 1)'), [
      { count_: 4, sum_itemCount: 8, percentile_duration_95: 90, rate: 50 },
    ]);
  });
  it('buckets time, reads custom dimensions, and has let, in, has and between', () => {
    assert.equal(run('requests | summarize count() by bin(timestamp, 1h)').length, 2);
    assert.deepEqual(run('requests | where tostring(customDimensions.tenant) == "y" | project name'), [{ name: 'GET /a' }]);
    assert.deepEqual(run("requests | where customDimensions['tenant'] == 'x' | count"), [{ Count: 1 }]);
    assert.deepEqual(run('let since = ago(10m); requests | where timestamp >= since | where resultCode !in ("200") | count'), [{ Count: 1 }]);
    assert.deepEqual(run('requests | where name has "b" and toint(resultCode) between (500 .. 599) | project c = toint(resultCode)'), [{ c: 503 }]);
    assert.deepEqual(run('requests | where name in~ ("get /A") | top 1 by duration | project-away customDimensions, timestamp, itemCount, operation_Id, resultCode'), [{ name: 'GET /a', success: false, duration: 90 }]);
  });
  it('divides whole numbers to whole numbers, and real ones not', () => {
    assert.deepEqual(run('requests | summarize a = countif(success == false) / count(), b = 1.0 * countif(success == false) / count(), c = todouble(count()) / 8, d = round(sum(duration) / count(), 1)'), [{ a: 0, b: 0.5, c: 0.5, d: 40 }]);
  });
  it('joins', () => {
    assert.equal(run('requests | join kind=inner (exceptions) on operation_Id').length, 2);
    const left = run('requests | join kind=leftouter (exceptions | summarize errors = count() by operation_Id) on operation_Id | project operation_Id, errors | order by operation_Id asc');
    assert.deepEqual(left.map((r) => r.errors), [null, 2, null, null]);
    assert.equal(run('requests | join kind=leftanti exceptions on $left.operation_Id == $right.operation_Id'.replace('exceptions on', '(exceptions) on')).length, 3);
  });
  it('says what is wrong, with the line', () => {
    for (const [q, line, re] of [
      ['requests\n| where sucess == false', 2, /no column "sucess"/],
      ['requests\n| where success = false', 2, /"=="/],
      ['request | count', 1, /no table "request"/],
      ['requests\n| filterr x', 2, /not an operator/],
      ['requests | where count() > 3', 1, /summarize/],
      ['requests | summarize name', 1, /not an aggregate/],
      ['requests where success == true', 1, /"\|" missing/],
    ])
      assert.throws(() => run(q), (e) => e.line === line && re.test(e.message), q);
  });
});

describe('Bicep', () => {
  const ST = "'Microsoft.Storage/storageAccounts@2023-05-01'";
  const ok = (text, params) => {
    const d = compileBicep(text, { params });
    assert.deepEqual(d.errors, []);
    return d;
  };
  it('works out params, vars, strings, loops, conditions and children', () => {
    const d = ok(
      `param env string = 'dev'
param names array = ['a', 'b']
var prefix = 'st\${env}'
resource st ${ST} = {
  name: take('\${prefix}\${uniqueString(resourceGroup().id)}', 24)
  location: resourceGroup().location
  sku: { name: env == 'prod' ? 'Standard_ZRS' : 'Standard_LRS' }
  kind: 'StorageV2'
}
resource blob 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = { parent: st, name: 'default' }
resource box 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = [for (n, i) in names: {
  parent: blob
  name: '\${n}\${i}'
}]
resource plan 'Microsoft.Web/serverfarms@2023-12-01' = if (env == 'prod') {
  name: 'p'
  location: resourceGroup().location
}
output url string = st.properties.primaryEndpoints.blob
output first string = box[0].name
`,
      { env: 'prod' },
    );
    assert.equal(d.resources[0].body.sku.name, 'Standard_ZRS');
    assert.deepEqual(d.resources.filter((r) => /containers$/.test(r.type)).map((r) => r.fullName.split('/').at(-1)), ['a0', 'b1']);
    assert.match(d.outputs.url, /^https:\/\/stprod\w+\.blob\.core\.windows\.net\/$/);
    assert.deepEqual([d.outputs.first, d.resources.at(-1).condition], ['a0', true]);
  });
  it('knows scopes, dependencies and values that only Azure knows', () => {
    const d = ok(`resource id 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = { name: 'id', location: 'x' }
resource st ${ST} existing = { name: 'files' }
resource ra 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(st.id, id.id, 'r')
  scope: st
  properties: { principalId: id.properties.principalId, roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'r') }
}
var bad = 'Key=\${st.listKeys().keys[0].value}'
output o string = bad`);
    const ra = d.resources.find((r) => r.declared === 'ra');
    assert.match(ra.scope, /storageAccounts\/files$/);
    assert.deepEqual([...ra.refs].sort(), ['id', 'st']);
    assert.equal(String(ra.body.properties.principalId), '⟦id.properties.principalId⟧');
    assert.equal(secretsIn(ra.body).length, 0);
    assert.equal(secretsIn(d.outputs).length, 1);
  });
  it('reads modules, spreads, lambdas, multi-line strings, nullable and safe access', () => {
    const d = ok(`param tags object = {}
param note string?
var a = map(filter(range(0, 4), n => n % 2 == 0), n => 'x\${n}')
var text = '''
hello'''
var merged = {
  ...tags
  k: note ?? 'none'
  z: tags.?missing ?? 1
}
module m './m.bicep' = {
  name: 'm'
  params: { list: a, text: text, merged: merged }
}
output id string = m.outputs.id`);
    assert.deepEqual(d.modules[0].params, { list: ['x0', 'x2'], text: 'hello', merged: { k: 'none', z: 1 } });
  });
  it('says what is wrong, with the line', () => {
    for (const [text, line, re] of [
      ['param a string = "x"', 1, /single quotes/],
      ['param a number = 1', 1, /int/],
      ["param a int = 'x'", 1, /is int/],
      ["param e string\nvar x = e", 1, /no default/],
      ["var a = 'x'\nvar b = '${c}'", 2, /"c" does not exist/],
      ["var a = 'x' + 'y'", 1, /joins text/],
      [`resource s ${ST} = {\n  location: 'x'\n}`, 1, /no "name"/],
      ["resource s 'Microsoft.Storage/storageAccounts' = { name: 'x' }", 1, /version/],
      [`resource s ${ST} = {\n  name: 'a'\n  name: 'b'\n}`, 3, /twice/],
      [`resource s ${ST} = {\n  name: 'a'\n  tags: { x: s.id }\n}\nresource t ${ST} = {\n  name: s\n}`, 3, /depends on itself/],
      [`resource s ${ST} = { name: 'a' }\nresource t ${ST} = {\n  name: 'b'\n  tags: { x: s }\n}`, 4, /whole resource/],
      ["resource c 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {\n  name: 'uploads'\n}", 2, /parts/],
      ["@allowed(['dev', 'prod'])\nparam e string = 'test'", 2, /'dev', 'prod'/],
      ['var a = [1, 2', 1, /Expected/],
      ['const x = 1', 1, /does not start a declaration/],
    ]) {
      const { ok, errors } = compileBicep(text);
      assert.equal(ok, false, text);
      assert.match(errors[0].message, re);
      assert.equal(errors[0].line, line, `${text}: ${errors[0].message}`);
    }
  });
});

describe('storage operations and roles', () => {
  const op = (service, method, path) => storageOperation(service, method, new URL(path, 'http://x'));
  const allowed = (role, action) => ROLES[role].some((p) => (p.endsWith('/*') ? action.startsWith(p.slice(0, -1)) : p === action));
  it('knows what a request does', () => {
    const read = op('blob', 'GET', '/lab1/uploads/a/b.txt');
    assert.match(read.action, /blobs\/read$/);
    assert.match(read.resource, /containers\/uploads\/blobs\/a\/b\.txt$/);
    assert.ok(allowed('Storage Blob Data Reader', read.action));
    assert.ok(!allowed('Storage Blob Data Reader', op('blob', 'PUT', '/lab1/uploads/a').action));
    assert.ok(!allowed('Contributor', read.action));
    const add = op('queue', 'POST', '/lab1/jobs/messages').action;
    const take = op('queue', 'GET', '/lab1/jobs/messages?numofmessages=1').action;
    assert.deepEqual([allowed('Storage Queue Data Message Sender', add), allowed('Storage Queue Data Message Sender', take)], [true, false]);
    assert.ok(allowed('Storage Queue Data Message Processor', op('queue', 'DELETE', '/lab1/jobs/messages/1?popreceipt=x').action));
    assert.ok(allowed('Storage Table Data Contributor', op('table', 'POST', '/lab1/files').action));
  });
});

describe('checks through the Node helper', () => {
  let helper;
  before(async () => {
    assert.ok(existsSync(join(root, 'node_modules', '@azure', 'storage-blob')), 'build the pack first: node scripts/playgrounds/build-packs.mjs azure --install');
    helper = await startHelper({ node: pinnedNode(), roots: [root], env: desktopEnv });
  });
  after(() => helper?.stop());

  const run = (code, checks, more = {}) =>
    helper.run({
      root,
      content: root,
      harness: 'harness/index.mjs',
      services: 'harness/services.mjs',
      timeoutMs: 25_000,
      memoryMb: 384,
      setupTimeoutMs: 120_000,
      step: { id: 's', key: 'l/s', checks: `export default async function check(ctx, t) {\n${checks}\n}`, extra: {} },
      code,
      ...more,
    });
  const all = (r) => assert.ok(r.passed, JSON.stringify(r, null, 1));
  const red = (r) => r.checks.find((c) => !c.ok);

  it('runs the real SDK against an empty account, and sees its requests', async () => {
    all(
      await run(
        `export async function save(blobs) { const c = blobs.getContainerClient('files'); await c.createIfNotExists(); await c.getBlockBlobClient('a b.txt').upload('hi', 2); console.log('saved'); }`,
        `const mod = await ctx.load(['save']); const s = await ctx.storage();
         t.equal(await s.names('files'), undefined, 'empty');
         const r = await ctx.watch(() => mod.save(s.blobs));
         if (!ctx.finished(t, r, 'saves')) return;
         t.equal(await s.text('files', 'a b.txt'), 'hi', 'there');
         t.equal(r.requests.map((x) => [x.method, x.path.split('/').slice(2).join('/'), x.status]), [['PUT', 'files', 201], ['PUT', 'files/a b.txt', 201]], 'two requests');
         const q = await s.queue('jobs'); await q.sendMessage('x'); t.equal(await s.count('jobs'), 1, 'queue');
         const x = await s.newTable('files'); await x.createEntity({ partitionKey: 'a', rowKey: 'b' }); t.equal((await s.rows('files')).length, 1, 'table');
         t.equal(ctx.logs(), ['saved'], 'logs');`,
      ),
    );
  });
  it('says an Azure error, a syntax error, a missing export and an unknown package in one line', async () => {
    const azure = await run(
      `export const read = (blobs) =>\n  blobs.getContainerClient('none').getBlobClient('x').downloadToBuffer();`,
      `const mod = await ctx.load(['read']); const s = await ctx.storage(); ctx.finished(t, await ctx.watch(() => mod.read(s.blobs)), 'reads');`,
    );
    assert.match(red(azure).message, /Azure answered 404 ContainerNotFound/);
    assert.match(red(await run('export const a = ;', `await ctx.load(['a']);`)).message, /syntax error/);
    assert.match(red(await run('export const b = 1;', `await ctx.load(['a']);`)).label, /`a` is exported/);
    assert.match(red(await run(`import x from 'lodash';`, `await ctx.load([]);`)).message, /"lodash" is not in this lab/);
  });
  it('signs in with a managed identity, and role assignments decide', async () => {
    all(
      await run(
        `import { DefaultAzureCredential } from '@azure/identity';
         import { BlobServiceClient } from '@azure/storage-blob';
         import { QueueClient } from '@azure/storage-queue';
         import { SecretClient } from '@azure/keyvault-secrets';
         const credential = new DefaultAzureCredential();
         export const blob = (url) => new BlobServiceClient(url, credential);
         export const queue = (url) => new QueueClient(url, credential);
         export const vault = (url) => new SecretClient(url, credential, { disableChallengeResourceVerification: true });`,
        `const cloud = await ctx.cloud(); const s = cloud.storage;
         await s.put('uploads', 'a.txt', 'one'); await s.put('other', 'a.txt', 'two'); await s.queue('jobs');
         const app = cloud.identity('app'); cloud.runAs(app); const mod = await ctx.load(['blob']);
         const blobs = mod.blob(cloud.url.blob); const get = (c) => blobs.getContainerClient(c).getBlobClient('a.txt').downloadToBuffer().then(String, (e) => e.statusCode + ' ' + e.details?.errorCode);
         t.equal(await get('uploads'), '403 AuthorizationPermissionMismatch', 'no role');
         cloud.assign(app, 'Owner', cloud.scope.subscription);
         t.equal(await get('uploads'), '403 AuthorizationPermissionMismatch', 'Owner reads no data');
         cloud.assign(app, 'Storage Blob Data Reader', cloud.scope.container('uploads'));
         t.equal([await get('uploads'), await get('other')], ['one', '403 AuthorizationPermissionMismatch'], 'only its container');
         t.equal((await ctx.attempt(() => blobs.getContainerClient('uploads').getBlockBlobClient('b').upload('x', 1))).error?.statusCode, 403, 'no writing');
         cloud.assign(app, 'Storage Queue Data Message Sender', cloud.scope.queue('jobs'));
         const q = mod.queue(cloud.url.queue + '/jobs'); await q.sendMessage('hi');
         t.equal((await ctx.attempt(() => q.receiveMessages())).error?.statusCode, 403, 'sends, does not receive');
         cloud.setSecret('db', 'one'); const v = mod.vault(cloud.url.vault);
         t.equal((await ctx.attempt(() => v.getSecret('db'))).error?.statusCode, 403, 'vault refuses');
         cloud.assign(app, 'Key Vault Secrets User', cloud.scope.vault);
         cloud.setSecret('db', 'two');
         t.equal((await v.getSecret('db')).value, 'two', 'the newest version');
         t.equal((await ctx.attempt(() => v.getSecret('nope'))).error?.code, 'SecretNotFound', 'missing secret');
         t.ok(cloud.tokenCalls.length <= 4, 'tokens are cached: ' + cloud.tokenCalls.length);`,
      ),
    );
  });
  it('knows user-assigned identities by client id, and user delegation SAS', async () => {
    all(
      await run(
        `import { DefaultAzureCredential } from '@azure/identity';
         import { BlobServiceClient, BlobSASPermissions } from '@azure/storage-blob';
         export const open = (url, managedIdentityClientId) => new BlobServiceClient(url, new DefaultAzureCredential({ managedIdentityClientId }));
         export async function share(blobs, name) {
           const now = Date.now(); const [startsOn, expiresOn] = [new Date(now - 60000), new Date(now + 600000)];
           const key = await blobs.getUserDelegationKey(startsOn, expiresOn);
           return blobs.getContainerClient('files').getBlobClient(name).generateUserDelegationSasUrl({ startsOn, expiresOn, permissions: BlobSASPermissions.parse('r') }, key);
         }`,
        `const mod = await ctx.load(['open', 'share']); const cloud = await ctx.cloud(); await cloud.storage.put('files', 'a.txt', 'one'); await cloud.storage.put('files', 'b.txt', 'two');
         const app = cloud.identity('app', { user: true }); cloud.runAs(app); cloud.assign(app, 'Storage Blob Data Reader', cloud.scope.account);
         const without = await ctx.attempt(() => mod.open(cloud.url.blob).getContainerClient('files').exists());
         t.ok(/identity/i.test(without.error?.message ?? ''), 'no system identity', String(without.error?.message));
         const blobs = mod.open(cloud.url.blob, app.clientId);
         const url = await mod.share(blobs, 'a.txt'); const r = await fetch(url);
         t.equal([r.status, await r.text()], [200, 'one'], 'the link reads');
         t.equal((await fetch(url.replace('a.txt', 'b.txt'))).status, 403, 'only that blob');
         t.equal((await fetch(url, { method: 'PUT', body: 'x', headers: { 'x-ms-blob-type': 'BlockBlob' } })).status, 403, 'only reading');
         cloud.unassignAll(); t.equal((await fetch(url)).status, 403, 'no more than its signer');`,
      ),
    );
  });
  it('hosts functions: routes, methods, keys, output bindings, retries and the poison queue', async () => {
    all(
      await run(
        `import { app, output } from '@azure/functions';
         const jobs = output.storageQueue({ queueName: 'jobs', connection: 'Files' });
         app.http('add', { route: 'files/{id}', methods: ['POST'], authLevel: 'function', extraOutputs: [jobs], handler: async (req, context) => {
           context.log('adding', req.params.id); context.extraOutputs.set(jobs, { id: req.params.id, ...(await req.json()) }); return { status: 202, jsonBody: { id: req.params.id, q: req.query.get('x') } }; } });
         app.http('boom', { methods: ['GET'], handler: async () => { throw new Error('no'); } });
         app.storageQueue('work', { queueName: 'jobs', connection: 'Files', return: output.storageBlob({ path: 'results/{id}.json', connection: 'Files' }), handler: async (job, context) => {
           if (job.bad) throw new Error('bad ' + context.triggerMetadata.dequeueCount); return { done: job.id }; } });`,
        `const s = await ctx.storage(); const host = ctx.functions(s); await ctx.load([]);
         t.equal((await host.http('POST', '/api/files/7', { body: {} })).status, 401, 'needs the key');
         const r = await host.http('POST', '/api/files/7?x=1', { body: { a: 1 }, key: host.key });
         t.equal([r.status, r.json], [202, { id: '7', q: '1' }], 'answers');
         t.equal([(await host.http('GET', '/api/files/7')).status, (await host.http('GET', '/files/7')).status, (await host.http('GET', '/api/boom')).status], [404, 404, 500], 'other answers');
         await host.http('POST', '/api/files/8', { body: { bad: true }, key: host.key });
         await host.drain();
         t.equal(await s.json('results', '7.json'), { done: '7' }, 'the result');
         t.equal(await s.count('jobs-poison'), 1, 'poison');
         t.equal(host.invocations.filter((i) => i.error?.message.startsWith('bad')).map((i) => i.error.message), ['bad 1', 'bad 2', 'bad 3', 'bad 4', 'bad 5'], 'five tries');`,
      ),
    );
  });
  it('never leaves the computer: no other host, no IMDS, no Azure CLI', async () => {
    const r = await run(
      `import { DefaultAzureCredential } from '@azure/identity';
       import { BlobServiceClient } from '@azure/storage-blob';
       export const token = () => new DefaultAzureCredential({ retryOptions: { maxRetries: 0 } }).getToken('https://storage.azure.com/.default');
       export const real = () => new BlobServiceClient('https://example.blob.core.windows.net', undefined, { retryOptions: { maxTries: 1 } }).getProperties();
       export const web = () => fetch('https://example.com');`,
      `const mod = await ctx.load(['token']);
       const seen = await ctx.watch(() => mod.token());
       t.ok(seen.error && seen.requests.every((x) => /127\\.0\\.0\\.1/.test(x.headers.host)), 'asks only here', ctx.show(seen.requests));
       t.ok(!/CLI|PowerShell|Visual Studio/i.test(seen.error.message), 'tries nothing else', seen.error.message);
       t.ok(/never leaves/.test((await ctx.attempt(() => mod.real())).error?.message), 'the SDK is refused');
       t.ok(/never leaves/.test((await ctx.attempt(() => mod.web())).error?.cause?.message), 'fetch is refused');`,
    );
    all(r);
  });
  it('has virtual time only where a step asks for it', async () => {
    const r = await run('', '', {
      step: { id: 's', key: 'l/s', extra: {}, checks: `export const virtualTime = true; export default async function check(ctx, t) { const r = await ctx.until(new Promise((f) => setTimeout(f, 3600000))); t.equal(r.elapsed, 3600000, 'an hour'); }` },
    });
    all(r);
    assert.ok(r.ms < 10_000);
  });
  it('reads Bicep and KQL from the editor, with the line of a mistake', async () => {
    all(await run(`output a string = 'x'`, `t.equal(ctx.bicep().outputs, { a: 'x' }, 'output');`));
    assert.match(red(await run(`\noutput a string = b`, `ctx.bicep();`)).message, /"b" does not exist.*\(line 2\)/);
    all(await run(`requests | count`, `t.equal(ctx.kql({ requests: [{ a: 1 }] }), [{ Count: 1 }], 'count');`));
    assert.match(red(await run(`requests\n| nope`, `ctx.kql({ requests: [] });`)).message, /line 2/);
  });
  it('stops an endless loop', async () => {
    const r = await run('export const a = 1; for (;;);', `await ctx.load(['a']);`, { timeoutMs: 3000 });
    assert.ok(r.stopped);
  });
});
