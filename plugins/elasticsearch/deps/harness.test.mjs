// Tests for the Elasticsearch plugin: the model against answers recorded from
// the real server (reference/), the facts the read-and-predict steps teach,
// and the harness through the real Node helper, as the desktop runs it:
//
//   node scripts/playgrounds/build-packs.mjs elasticsearch --install
//   node --test plugins/elasticsearch/deps/harness.test.mjs
//
// (In deps/, so the app doesn't ship it with the plugin's files.)
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

import { products } from '../harness/data.mjs';
import { createAnalysis } from '../harness/engine/analysis.mjs';
import { createCluster } from '../harness/engine/cluster.mjs';
import { recorded, replay } from './reference/compare.mjs';
import { scenarios } from './reference/scenarios.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');

/** Where the model is allowed to differ from the real server, and why. */
const KNOWN = {
  'index: create, get, delete, errors #16': 'the "did you mean" of an unknown setting',
  'search: explain #11': 'how explain writes the range of a scaled_float',
  'point in time #2': 'the id is made up by the server',
  'point in time #4': 'the message for an id that is no id',
  'paging with a point in time #2': 'the id is made up by the server',
  'errors inside a bool #17': 'the message for an id that is no id',
  'cat and health #1': 'the real server has system indices of its own',
};

describe('the model answers like Elasticsearch 9.6.0', () => {
  for (const s of scenarios)
    it(s.name, async () => {
      assert.equal(recorded[s.name]?.length, s.calls.length, 'the scenario has no recorded answers: run reference/record.mjs');
      const wrong = (await replay(s)).filter((r) => r.diff.length && !KNOWN[`${s.name} #${r.i}`]);
      assert.deepEqual(wrong.map((r) => `#${r.i} ${r.method} ${r.path}: ${r.diff.slice(0, 3).join('; ')}`), []);
    });
});

describe('what the read-and-predict steps teach is what the real server said', () => {
  const real = (name) => recorded[`lesson: ${name}`].map((r) => r.body);
  const ids = (r) => r.hits.hits.map((h) => h._id);
  it('analysis/tokens: C++ becomes c', () => {
    const [job, fox, stems] = real('what is left of C++');
    assert.deepEqual(job.tokens.map((x) => x.token), ['node.js', 'c', 'developers', 'wi', 'fi']);
    assert.deepEqual(fox.tokens.map((x) => x.token), ['the', 'quick', 'brown', 'fox']);
    assert.deepEqual(stems.tokens.map((x) => x.token), ['univers', 'univers']);
  });
  it('documents/dynamic-trap: 21.7 is cut to 21, n/a is refused', () => {
    const [, second, third, above, below] = real('the first document decides');
    assert.equal(second.result, 'created');
    assert.equal(third.status, 400);
    assert.match(third.error.reason, /failed to parse field \[value\] of type \[long\] in document with id '3'\. Preview of field's value: 'n\/a'/);
    assert.deepEqual([ids(above), ids(below)], [[], ['1', '2']]);
    assert.equal(below.hits.hits[1]._source.value, 21.7);
  });
  it('queries/should-trap: a filter makes should optional', () => {
    const [, , alone, filtered, fixed] = real('the should that does nothing');
    assert.equal(alone.hits.total.value, 4);
    assert.equal(filtered.hits.total.value, 6);
    assert.ok(filtered.hits.hits.slice(0, 3).every((h) => h._score > 0) && filtered.hits.hits.slice(3).every((h) => h._score === 0));
    assert.equal(fixed.hits.total.value, 3);
  });
  it('relevance/stuffing: six times the word is worth a fifth more', () => {
    const [stuffed, plain] = real('mouse mouse mouse')[2].hits.hits;
    assert.deepEqual([stuffed._id, plain._id], ['2', '1']);
    assert.equal((stuffed._score / plain._score).toFixed(2), '1.19');
    const tf = (h) => h._explanation.details[0].details[2].value.toFixed(2);
    assert.deepEqual([tf(stuffed), tf(plain)], ['0.77', '0.64']);
  });
  it('aggregations/approximate: the stand is missing', () => {
    const [, , cut, whole] = real('counts that are a little wrong');
    assert.deepEqual(cut.aggregations.top.buckets, [{ key: 'chair', doc_count: 95 }, { key: 'lamp', doc_count: 90 }]);
    assert.equal(cut.aggregations.top.doc_count_error_upper_bound, 130);
    assert.deepEqual(whole.aggregations.top.buckets[0], { key: 'stand', doc_count: 118 });
    assert.equal(whole.aggregations.top.doc_count_error_upper_bound, 0);
  });
  it('writes/near-real-time: found by id, not by a search', () => {
    const [, , search, get] = real('saved, but not found');
    assert.deepEqual([search.hits.total.value, get.found], [0, true]);
  });
  it('paging/deep-paging: the window ends at 10,000', () => {
    const r = recorded['search: sort, paging, source, highlight'][17];
    assert.match(r.body.error.failed_shards[0].reason.reason, /Result window is too large, from \+ size must be less than or equal to: \[10000\]/);
  });
  it('beyond/hybrid: the rrf retriever needs a licence', () => {
    assert.equal(recorded.vectors[11].status, 403);
  });
});

describe('the model on its own', () => {
  const start = () => {
    const cluster = createCluster();
    return { cluster, ask: (method, path, body) => { const u = new URL(path, 'http://x'); return cluster.handle({ method, path: u.pathname, query: Object.fromEntries(u.searchParams), text: body === undefined ? '' : Array.isArray(body) ? `${body.map((l) => JSON.stringify(l)).join('\n')}\n` : JSON.stringify(body) }); } };
  };
  it('refuses what it does not have, and says so', async () => {
    const { ask, cluster } = start();
    await ask('PUT', '/a', { mappings: { properties: { t: { type: 'text' } } } });
    for (const [method, path, body, what] of [
      ['POST', '/a/_search', { query: { regexp: { t: 'x.*' } } }, /\[regexp\] query/],
      ['POST', '/a/_search', { query: { match_all: {} }, suggest: {} }, /\[suggest\] in a search/],
      ['POST', '/a/_search', { aggs: { x: { significant_terms: { field: 't' } } } }, /\[significant_terms\] aggregation/],
      ['PUT', '/b', { mappings: { properties: { p: { type: 'geo_point' } } } }, /field type \[geo_point\]/],
      ['PUT', '/b', { settings: { analysis: { analyzer: { g: { type: 'german' } } } } }, /analyzer \[german\]/],
      ['POST', '/a/_update/1', { script: 'ctx._source.n++' }, /scripted updates/],
      ['GET', '/a/_search?q=x', undefined, /URL parameter \[q\]/],
      ['GET', '/_nodes', undefined, /API GET \/_nodes/],
      ['POST', '/a/_search?scroll=1m', {}, /\[scroll\].*search_after/],
    ]) {
      const r = await ask(method, path, body);
      assert.equal(r.status, 400, path);
      assert.equal(r.body.error.type, 'not_in_this_lab', JSON.stringify(r.body));
      assert.match(r.body.error.reason, what);
      assert.match(r.body.error.reason, /^Real Elasticsearch has .*, but this lab's model of it does not\./);
    }
    cluster.close();
  });
  it('refreshes by itself after a second, and keeps a wait_for waiting until then', async () => {
    const { ask, cluster } = start();
    await ask('PUT', '/r');
    await ask('PUT', '/r/_doc/1', { a: 1 });
    const count = async () => (await ask('GET', '/r/_count')).body.count;
    assert.equal(await count(), 0);
    const from = Date.now();
    await ask('PUT', '/r/_doc/2?refresh=wait_for', { a: 1 });
    assert.ok(Date.now() - from > 300, 'it waited for the refresh');
    assert.equal(await count(), 2);
    cluster.close();
  });
  it('forgets deleted documents in the statistics after a force merge', async () => {
    const { ask, cluster } = start();
    await ask('PUT', '/m', { mappings: { properties: { t: { type: 'text' } } } });
    await ask('POST', '/m/_bulk?refresh=true', ['cat', 'cat', 'dog'].flatMap((t, i) => [{ index: { _id: String(i) } }, { t }]));
    const score = async () => (await ask('POST', '/m/_search', { query: { match: { t: 'cat' } } })).body.hits.max_score;
    const first = await score();
    await ask('DELETE', '/m/_doc/1?refresh=true');
    assert.equal(await score(), first);
    await ask('POST', '/m/_forcemerge?max_num_segments=1');
    assert.ok((await score()) > first);
    cluster.close();
  });
  it('a search with the old searcher goes on while others write', async () => {
    const { ask, cluster } = start();
    await ask('PUT', '/p/_doc/1?refresh=true', { a: 1 });
    const { id } = (await ask('POST', '/p/_pit?keep_alive=1m')).body;
    await ask('DELETE', '/p');
    assert.equal((await ask('POST', '/_search', { pit: { id } })).body.hits.total.value, 1);
    cluster.close();
  });
  it('the relevance lesson’s story is true: "cable" finds headphones first', async () => {
    const { ask, cluster } = start();
    await ask('PUT', '/products', { mappings: { properties: { name: { type: 'text' }, description: { type: 'text', analyzer: 'english' } } } });
    await ask('POST', '/products/_bulk?refresh=true', products.flatMap((p) => [{ index: { _id: p.sku } }, { name: p.name, description: p.description }]));
    const r = await ask('POST', '/products/_search', { query: { multi_match: { query: 'cable', fields: ['name', 'description'] } } });
    assert.equal(r.body.hits.hits[0]._source.name, 'Wired headphones');
    cluster.close();
  });
  it('long texts and odd characters do no harm', () => {
    const standard = createAnalysis().get('standard');
    assert.equal(standard('word '.repeat(20_000)).length, 20_000);
    assert.deepEqual(standard('a'.repeat(600)).map((x) => x.token.length), [255, 255, 90]);
    assert.deepEqual(standard('\u0000 \ud800 … ---').length, 0);
  });
});

/** The pinned Node build-packs.mjs downloaded, else this one. */
function pinnedNode() {
  const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
  const platform = `${process.platform}-${process.arch}`;
  const build = pin.builds[platform];
  const bin = build && join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${platform}`, build.binary);
  return bin && existsSync(bin) ? bin : process.execPath;
}
/** The environment the desktop gives the helper (`minimal_env` in crates/offerpath-playgrounds/src/helper.rs): no TEMP, no home. */
const desktopEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => ['PATH', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT', 'LANG'].includes(k.toUpperCase())));
if (process.platform === 'win32') for (const k of ['TEMP', 'TMP', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'USERNAME', 'USERDOMAIN']) desktopEnv[k] = '';

describe('the harness, through the Node helper', { skip: !existsSync(join(root, 'node_modules')) && 'no pack: node scripts/playgrounds/build-packs.mjs elasticsearch --install' }, () => {
  let helper;
  before(async () => {
    helper = await startHelper({ node: pinnedNode(), roots: [root], env: desktopEnv });
  });
  after(() => helper?.stop());
  const run = (code, checks, more = {}) =>
    helper.run({ root, content: root, harness: 'harness/index.mjs', timeoutMs: 20_000, memoryMb: 384, setupTimeoutMs: 120_000, step: { id: 't', key: 't/t', title: 't', check: 'script', checks, extra: {} }, code, ...more });
  const body = (text) => `export default async function check(ctx, t) { ${text} }`;
  const red = (r) => r.checks.filter((c) => !c.ok).map((c) => `${c.label}: ${c.message}`);

  it('runs the official client against the model, and shows what was sent', async () => {
    const r = await run(
      "export const find = async (c) => (await c.search({ index: 'products', query: { match: { name: 'mouse' } } })).hits.total.value;",
      body("const { find } = await ctx.load(['find']); await ctx.products(); t.equal(await ctx.call('find', () => find(ctx.client)), 4, 'four mice');"),
    );
    assert.deepEqual(red(r), []);
    assert.match(r.output.find((o) => o.type === 'text').text, /POST \/products\/_search → 200, 4 found/);
  });
  it('a syntax error, a missing export and a crash while loading are one red line', async () => {
    const check = body("await ctx.load(['find']); t.pass('never');");
    assert.match(red(await run('export const find = (;', check)).join(), /^Your code loads: Your code has a syntax error/);
    assert.match(red(await run('export const other = 1;', check)).join(), /^`find` is exported: Keep `export`/);
    assert.match(red(await run('\n\nundefinedThing();\nexport const find = 1;', check)).join(), /ReferenceError.*\(your code, line 3\)/);
    assert.match(red(await run("import { Client } from 'elastic';\nexport const find = 1;", check)).join(), /The package "elastic" is not in this lab/);
  });
  it('an error of Elasticsearch is its status, type and reason, with the line', async () => {
    const check = body("const { go } = await ctx.load(['go']); await ctx.products(); await ctx.call('go runs', () => go(ctx.client));");
    const go = (q) => `export async function go(client) {\n  return await client.search({ index: 'products', query: ${q} });\n}`;
    assert.match(red(await run(go('{ nope: {} }'), check)).join(), /^go runs: It threw: Elasticsearch answered 400 parsing_exception: unknown query \[nope\] \(your code, line 2\)$/);
    assert.match(red(await run(go('{ bool: { must: [{ nope: {} }] } }'), check)).join(), /400 parsing_exception: unknown query \[nope\] \(your code, line 2\)$/);
    assert.match(red(await run(go('{ bool: { must: [{}] } }'), check)).join(), /\[bool\] failed to parse field \[must\] \(query malformed, empty clause found/);
    assert.match(red(await run(go("{ regexp: { name: 'm.*' } }"), check)).join(), /Real Elasticsearch has the \[regexp\] query, but this lab's model of it does not\./);
    assert.match(red(await run("export const go = (c) => c.get({ index: 'products', id: 'zz' });", check)).join(), /answered 404: there is no document "zz" in products/);
  });
  it('a promise nobody awaits, and a loop that never ends', async () => {
    const check = body("const { go } = await ctx.load(['go']); await ctx.call('go runs', () => go(ctx.client)); await ctx.sleep(300); t.pass('done');");
    assert.match(red(await run("export function go(c) { c.get({ index: 'no', id: '1' }); }", check)).join(), /Nothing crashed in the background: A promise was rejected and nothing caught it: .*no such index \[no\].*Is an await missing\?/);
    const stuck = await run('export function go() { for (;;); }', check, { timeoutMs: 3000 });
    assert.equal(stuck.passed, false);
    assert.match(red(stuck).join(), /Stopped after 3 seconds/);
  });
  it('names no port, folder or user', async () => {
    const r = await run(
      "export async function go(c) { console.log(import.meta.url, String(c.connectionPool?.connections?.[0]?.url)); throw new Error(import.meta.filename); }",
      body("const { go } = await ctx.load(['go']); await ctx.call('go runs', () => go(ctx.client));"),
    );
    const all = JSON.stringify(r);
    assert.doesNotMatch(all, /127\.0\.0\.1|Users|worktrees|\/home\//);
  });
  it('runs side by side have a server each', async () => {
    const code = "export const save = (c, n) => c.index({ index: 'same', id: '1', document: { n } });";
    const check = (n) => body(`const { save } = await ctx.load(['save']); await save(ctx.client, ${n}); await ctx.sleep(400); t.equal((await ctx.admin.get({ index: 'same', id: '1' }))._source.n, ${n}, 'own data');`);
    const results = await Promise.all([1, 2].map((n) => run(code, check(n))));
    assert.deepEqual(results.map(red), [[], []]);
  });
});
