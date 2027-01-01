// Tests for the AI plugin's stand-ins (the scripted model over local HTTP, the
// virtual clock that waits for that traffic, the embeddings, the store) and
// its harness through the real Node helper:
//
//   node scripts/playgrounds/build-packs.mjs ai --install
//   node --test plugins/ai/deps/harness.test.mjs
//
// (In deps/, so the app doesn't ship it with the plugin's files.) What the
// lessons say about the lab's own search and embeddings is asserted here too.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

import { createClock } from '../harness/clock.mjs';
import { chunksOf, DOCS } from '../harness/docs.mjs';
import { embedText } from '../harness/embed.mjs';
import { validate } from '../harness/lib/schema.mjs';
import { createLlm } from '../harness/llm.mjs';
import { startModel } from '../harness/model.mjs';
import { createStore, createTable } from '../harness/store.mjs';
import { open, serve } from '../harness/web.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');
const hi = [{ role: 'user', content: 'Hi' }];

/** A model and its client on a fresh clock, which is behind the globals for the length of one test. */
const withModel = (fn, options) => async () => {
  const clock = createClock();
  const undo = clock.install();
  const m = await startModel(clock, options);
  try {
    await fn({ m, llm: createLlm(m), clock });
  } finally {
    await m.close();
    undo();
  }
};
const collect = async (stream, into = []) => {
  for await (const piece of stream) into.push(piece);
  return into;
};

describe('the clock and local HTTP', () => {
  it(
    'gives every answer its exact virtual time, one after the other and in parallel',
    withModel(async ({ m, llm, clock }) => {
      m.reply({ text: 'slow', delayMs: 30_000 }, { text: 'quick', delayMs: 10 });
      const one = await clock.until(llm.chat({ messages: hi }));
      assert.deepEqual([one.value.text, one.elapsed], ['slow', 30_000]);
      assert.equal((await clock.until(llm.chat({ messages: hi }))).elapsed, 10);
      const start = clock.now();
      const both = await clock.until(Promise.all([llm.chat({ messages: hi }), llm.chat({ messages: hi }), llm.embed(['a'])]));
      assert.equal(both.elapsed, 300);
      assert.deepEqual(m.requests.slice(2).map((r) => r.at - start), [0, 0]);
    }),
  );
  it(
    'cancels a call: the signal’s reason, the exact time, and the server notices',
    withModel(async ({ m, llm, clock }) => {
      m.reply({ text: 'late', delayMs: 60_000 });
      const r = await clock.until(llm.chat({ messages: hi, signal: AbortSignal.timeout(2000) }));
      assert.deepEqual([r.error.name, r.elapsed, m.requests[0].aborted], ['TimeoutError', 2000, true]);
    }),
  );
  it(
    'does not count fetch’s own timers, so a promise that never settles is found at once',
    withModel(async ({ llm, clock }) => {
      await clock.until(llm.chat({ messages: hi }));
      assert.equal(clock.pending(), 0);
      const stuck = await clock.until(new Promise(() => {}));
      assert.deepEqual([stuck.stuck, stuck.elapsed], [true, 0]);
    }),
  );
  it(
    'gives a browser’s view of a streaming handler, and tells the handler when the browser leaves',
    withModel(async ({ clock }) => {
      let closed = false;
      const web = await serve(async (req, res) => {
        res.on('close', () => (closed = true));
        for (const n of [1, 2, 3]) {
          res.write(`data: ${n}\n\n`);
          await new Promise((r) => setTimeout(r, 1000));
        }
        res.end('event: done\ndata: {}\n\n');
      }, String);
      const { value: page } = await clock.until(open(clock, web.url));
      await clock.until(page.ended);
      assert.deepEqual(page.chunks.map((c) => c.at), [0, 1000, 2000, 3000]);
      assert.deepEqual(page.events().at(-1), { event: 'done', data: {} });
      assert.equal(page.broken, false);
      closed = false;
      const { value: left } = await clock.until(open(clock, web.url));
      left.close();
      await clock.settle();
      assert.equal(closed, true);
    }),
  );
});

describe('the scripted model', () => {
  it(
    'answers with usage, cuts at max_tokens, and refuses what a real API refuses',
    withModel(async ({ m, llm, clock }) => {
      m.brain = () => 'A sentence that is longer than the limit.';
      const cut = (await clock.until(llm.chat({ messages: hi, maxTokens: 2 }))).value;
      assert.deepEqual([cut.finish, cut.text, cut.usage], ['length', 'A senten', { input: 1, output: 2 }]);
      const refused = async (messages) => (await clock.until(llm.chat({ messages }))).error;
      assert.equal((await refused([])).status, 400);
      assert.match((await refused([{ role: 'robot', content: 'x' }])).message, /role must be one of/);
      assert.match((await refused([{ role: 'user' }])).message, /content must be a string/);
      assert.match((await refused([...hi, { role: 'tool', toolCallId: 'c1', content: 'x' }])).message, /must answer a tool call/);
      const calls = { role: 'assistant', content: '', toolCalls: [{ id: 'a', name: 'f', arguments: '{}' }, { id: 'b', name: 'f', arguments: '{}' }] };
      assert.match((await refused([...hi, calls, { role: 'tool', toolCallId: 'a', content: 'x' }])).message, /missing: b/);
      assert.match((await refused([{ role: 'user', content: 'x'.repeat(5000) }])).message, /context window is 1000 tokens/);
    }, { contextWindow: 1000 }),
  );
  it(
    'plays a 429 with Retry-After, a 503, a dropped connection and a wrong key',
    withModel(async ({ m, llm, clock }) => {
      m.reply({ fail: 429, retryAfter: 7 }, { fail: 503 }, { drop: true });
      const errors = [];
      for (let i = 0; i < 3; i++) errors.push((await clock.until(llm.chat({ messages: hi }))).error);
      assert.deepEqual(errors.map((e) => [e.status, e.retryAfterMs, e.code]), [[429, 7000, undefined], [503, undefined, undefined], [undefined, undefined, 'NO_ANSWER']]);
      const stranger = createLlm({ url: m.url, apiKey: 'nope' });
      assert.equal((await clock.until(stranger.chat({ messages: hi }))).error.status, 401);
    }),
  );
  it(
    'streams in time, in pieces that ignore the events’ borders, and can break off',
    withModel(async ({ m, llm, clock }) => {
      m.reply({ text: 'Größe M für 5 € ✓', cutEvery: 3, chunkMs: 1 }, { text: 'one two three', drop: true });
      assert.equal((await clock.until(collect(llm.stream({ messages: hi })))).value.join(''), 'Größe M für 5 € ✓');
      const pieces = [];
      const broken = await clock.until(collect(llm.stream({ messages: hi }), pieces));
      assert.deepEqual([pieces.join(''), broken.error.code], ['one two three', 'BROKEN_OFF']);
    }),
  );
});

describe('embeddings, documents and the store', () => {
  const library = async () => {
    const store = createStore();
    await store.upsert(chunksOf(DOCS).map((c) => ({ ...c, vector: embedText(c.text) })));
    return store;
  };
  const similarity = (a, b) => embedText(a).reduce((s, x, i) => s + x * embedText(b)[i], 0);

  it('embeds deterministically, with the length 1, and zeros for nothing', () => {
    const v = embedText('How do I get my money back?');
    assert.deepEqual(v, embedText('How do I get my money back?'));
    assert.ok(Math.abs(Math.hypot(...v) - 1) < 1e-4);
    assert.ok(embedText('?!').every((x) => x === 0));
  });
  it('fails and shines where the lesson on hybrid search says so', async () => {
    const store = await library();
    const first = async (q) => ({ vector: (await store.vectorSearch(embedText(q), { k: 3 })).map((r) => r.id), keyword: (await store.keywordSearch(q, { k: 3 })).map((r) => r.id) });
    const money = await first('How do I get my money back?');
    assert.match(money.vector[0], /refunds#/);
    assert.deepEqual(money.keyword, []);
    const code = await first('What does E-4012 mean?');
    assert.equal(code.vector[0], 'error-codes#2'); // the part about E-5007
    assert.equal(code.keyword[0], 'error-codes#0');
  });
  it('has the near and the dangerous question pairs of the lesson on caching', () => {
    assert.ok(similarity('How do I cancel my plan?', 'I want to quit my subscription') > 0.92);
    assert.ok(similarity('How do I cancel my plan?', 'How do I renew my plan?') < 0.8);
    assert.ok(similarity('What does E-4012 mean?', 'What does E-4013 mean?') > 0.99);
  });
  it('filters before it takes the best k, and remembers what it was asked', async () => {
    const store = await library();
    const where = { tenantId: ['acme', 'public'], audience: 'customer' };
    const rows = await store.vectorSearch(embedText('What discount is in the contract?'), { k: 2, where });
    assert.equal(rows[0].docId, 'acme-contract');
    assert.ok(!('vector' in rows[0]) && rows[0].score > 0.3);
    assert.deepEqual(store.searches, [{ type: 'vector', k: 2, where, returned: rows.map((r) => r.id) }]);
    assert.deepEqual(await store.vectorSearch(embedText('contract'), { k: 5, where: { tenantId: undefined } }), []);
    rows[0].text = 'changed';
    assert.ok(!store.rows().some((r) => r.text === 'changed'));
  });
  it('has a table that refuses a second row and gives a taken row to one caller only', async () => {
    const table = createTable();
    await table.insert('a', { n: 1 });
    await assert.rejects(table.insert('a', { n: 2 }), { code: 'DUPLICATE' });
    assert.deepEqual(await Promise.all([table.take('a'), table.take('a')]), [{ n: 1 }, undefined]);
  });
  it('validates the part of JSON Schema that the lessons use', () => {
    const schema = { type: 'object', properties: { n: { type: 'integer', minimum: 1, maximum: 5 }, kind: { enum: ['a', 'b'] }, tags: { type: 'array', items: { type: 'string' }, maxItems: 2 }, date: { type: ['string', 'null'], pattern: '^\\d+$' } }, required: ['n'], additionalProperties: false };
    assert.deepEqual(validate(schema, { n: 3, kind: 'a', tags: ['x'], date: null }), []);
    assert.deepEqual(validate(schema, { n: 2.5 }), ['n: must be integer, got 2.5']);
    assert.deepEqual(validate(schema, { kind: 'c', tags: [1], date: 'x', constructor: 1 }).map((e) => e.split(':')[0]), ['n', 'kind', 'tags[0]', 'date', 'constructor']);
    assert.equal(validate(schema, null).length, 1);
    assert.equal(validate(schema, []).length, 1);
  });
});

describe('the harness in the Node helper', () => {
  let helper;
  before(async () => {
    const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
    const platform = `${process.platform}-${process.arch}`;
    const pinned = join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${platform}`, pin.builds[platform].binary);
    helper = await startHelper({ node: existsSync(pinned) ? pinned : process.execPath, roots: [root] });
  });
  after(() => helper.stop());
  const run = (code, checks) =>
    helper.run({
      root,
      content: root,
      harness: 'harness/index.mjs',
      timeoutMs: 12_000,
      memoryMb: 256,
      step: { id: 's', key: 'l/s', title: 's', check: { type: 'script' }, starter: '', solution: '', checks, extra: {} },
      code,
    });
  const go = `export default async (ctx, t) => { const mod = await ctx.load(['go']); if (!mod) return; const m = await ctx.model(); m.reply('Hello'); const r = await ctx.until(mod.go(m)); if (ctx.finished(t, r, 'It finishes')) t.equal(r.value, 'Hello', 'value'); };`;

  it('runs a call, shows what the model received, and gives learner code ./schema.mjs', async () => {
    const r = await run(`import { validate } from './schema.mjs'; export const go = async ({ llm }) => (validate({}, 1), (await llm.chat({ messages: [{ role: 'user', content: 'Hi' }] })).text);`, go);
    assert.equal(r.passed, true, JSON.stringify(r.checks));
    const shown = r.output.find((o) => o.type === 'json');
    assert.deepEqual([shown.value.messages, shown.value.reply], [hi, 'Hello']);
  });
  it('turns a syntax error, a missing export, a stuck promise and a background rejection into red lines', async () => {
    const first = async (code) => (await run(code, go)).checks.find((c) => !c.ok).message;
    assert.match(await first('export const go = (;'), /syntax error/);
    assert.match(await first('export const other = 1;'), /Keep `export` on `go`/);
    assert.match(await first('export const go = () => new Promise(() => {});'), /never finished/);
    assert.match(await first(`export const go = async () => { throw new Error('no'); };`), /It rejected: no \(your code, line 1\)/);
    assert.match(await first(`export const go = async () => { Promise.reject(new Error('lost')); return 'Hello'; };`), /nothing caught it: lost/);
  });
  it('lets nothing leave the computer, whatever the learner’s code uses', async () => {
    const tries = {
      fetch: `await fetch('https://example.com/')`,
      https: `await new Promise((ok, no) => https.get('https://example.com/', ok).on('error', no))`,
      net: `await new Promise((ok, no) => net.connect(80, '93.184.215.14', ok).on('error', no))`,
      socket: `await new Promise((ok, no) => new net.Socket().connect({ host: 'example.com', port: 80 }, ok).on('error', no))`,
    };
    for (const [name, code] of Object.entries(tries)) {
      const r = await run(`import https from 'node:https'; import net from 'node:net'; export const go = async () => { ${code}; return 'Hello'; };`, go);
      assert.match(r.checks[0].message, /never leaves your computer/, name);
    }
  });
  it('stops an endless loop', async () => {
    const r = await run(`export const go = async () => { for (;;); };`, go);
    assert.equal(r.passed, false);
    assert.equal(r.stopped, true);
  });
});
