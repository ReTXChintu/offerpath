// Tests for the Python plugin's harness, through the real Node helper with
// the real pack (Pyodide and the snapshot), as the desktop runs a check:
//
//   node scripts/playgrounds/build-packs.mjs python --install
//   node --test plugins/python/deps/harness.test.mjs
//
// (In deps/, so the app doesn't ship it with the plugin's files.)
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');

/** The pinned Node build-packs.mjs downloaded, else this one. */
function pinnedNode() {
  const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
  const build = pin.builds[`${process.platform}-${process.arch}`];
  const bin = build && join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${process.platform}-${process.arch}`, build.binary);
  return bin && existsSync(bin) ? bin : process.execPath;
}

const ADD_CHECKS = `def check(ctx, t):
    m = ctx.load("add")
    if not m:
        return
    t.equal(m.add(2, 3), 5, "add(2, 3) is 5")
    t.equal(m.add(-1, 1), 0, "add(-1, 1) is 0")
`;

let helper;
const run = (code, checks = ADD_CHECKS, extra = {}) =>
  helper.run({
    root,
    content: root,
    harness: 'harness/index.mjs',
    timeoutMs: 20000,
    memoryMb: 384,
    setupTimeoutMs: 60000,
    step: { id: 't', key: 'test/t', title: 'T', check: { type: 'lib' }, extra: { 'checks.py': checks, ...extra } },
    code,
  });

describe('python harness', { timeout: 180_000 }, () => {
  before(async () => {
    assert.ok(
      existsSync(join(root, 'pack-data', 'python.snapshot')),
      'Build the pack first: node scripts/playgrounds/build-packs.mjs python --install',
    );
    helper = await startHelper({ node: pinnedNode(), roots: [root] });
  });
  after(() => helper?.stop());

  it('passes a right answer', { timeout: 60_000 }, async () => {
    const r = await run('def add(a, b):\n    return a + b\n');
    assert.equal(r.passed, true, JSON.stringify(r.checks));
    assert.deepEqual(
      r.checks.map((c) => c.label),
      ['add(2, 3) is 5', 'add(-1, 1) is 0'],
    );
  });

  it('shows expected and got, with exact types', { timeout: 60_000 }, async () => {
    const r = await run('def add(a, b):\n    return float(a + b)\n');
    assert.equal(r.passed, false);
    const red = r.checks.find((c) => !c.ok);
    assert.equal(red.expected, '5');
    assert.equal(red.got, '5.0');
    assert.match(red.message, /types differ: expected int, got float/);
  });

  it('points an error at the line of the learner code', { timeout: 60_000 }, async () => {
    const r = await run('def add(a, b):\n    x = 1\n    return a + b + undefined_name\n');
    const red = r.checks.find((c) => !c.ok);
    assert.equal(red.label, 'Your code runs');
    assert.match(red.message, /NameError: name 'undefined_name' is not defined \(your code, line 3\)/);
  });

  it('reports a failing pytest assert with its line', { timeout: 60_000 }, async () => {
    const checks = `FILE = "test_cart.py"
def check(ctx, t):
    r = ctx.pytest()
    t.equal(r.collected, 2, "Two tests")
    t.equal(r.passed, ["test_ok"], "Only test_ok passes")
    f = r.first_failure()
    t.equal(f["name"], "test_total", "test_total fails")
    t.equal(f["line"], 6, "On line 6")
    t.ok("assert 3 == 4" in f["message"], "pytest's own message", f["message"])
`;
    const r = await run(
      'def total(xs):\n    return sum(xs)\n\n\ndef test_total():\n    assert total([1, 2]) == 4\n\n\ndef test_ok():\n    assert total([]) == 0\n',
      checks,
    );
    assert.equal(r.passed, true, JSON.stringify(r.checks));
  });

  it('names a syntax error and its line', { timeout: 60_000 }, async () => {
    const r = await run('def add(a, b)\n    return a + b\n');
    assert.equal(r.passed, false);
    assert.equal(r.checks[0].label, 'Your code loads');
    assert.match(r.checks[0].message, /SyntaxError on line 1/);
  });

  it('stops an endless loop and keeps the lines before it', { timeout: 60_000 }, async () => {
    const checks = `LIMIT = 2
def check(ctx, t):
    t.good("Before the loop")
    m = ctx.load("spin")
    m.spin()
`;
    const started = Date.now();
    const r = await run('def spin():\n    n = 0\n    while True:\n        n += 1\n', checks);
    assert.equal(r.passed, false);
    assert.equal(r.checks[0].label, 'Before the loop');
    const stop = r.checks.at(-1);
    assert.equal(stop.label, 'Your code finishes in time');
    assert.match(stop.message, /Stopped after 2 seconds/);
    assert.ok(Date.now() - started < 15_000, 'stopped well before the helper limit');
  });

  it('stops a loop that swallows the interrupt', { timeout: 60_000 }, async () => {
    const checks = `LIMIT = 1
def check(ctx, t):
    m = ctx.load("spin")
    m.spin()
`;
    const r = await run('def spin():\n    while True:\n        try:\n            while True:\n                pass\n        except:\n            pass\n', checks);
    const stop = r.checks.at(-1);
    assert.match(stop.message, /Stopped after 1 seconds.*bare `except:`/s);
  });

  it('captures what the code prints', { timeout: 60_000 }, async () => {
    const checks = `def check(ctx, t):
    m = ctx.load("greet")
    m.greet("Ada")
    t.equal(ctx.logs(), ["Hello, Ada!"], "It prints the greeting")
`;
    const r = await run('print("loading")\ndef greet(name):\n    print(f"Hello, {name}!")\n', checks);
    assert.equal(r.passed, false, 'the load line is in the logs too');
    const logs = r.output.find((o) => o.type === 'logs');
    assert.deepEqual(logs.lines, ['loading', 'Hello, Ada!']);
  });

  it('awaits an async check', { timeout: 60_000 }, async () => {
    const checks = `import asyncio
async def check(ctx, t):
    m = ctx.load("both")
    t.equal(await m.both(), [1, 2], "gather keeps the order")
`;
    const r = await run(
      'import asyncio\n\nasync def one(n, s):\n    await asyncio.sleep(s)\n    return n\n\nasync def both():\n    return list(await asyncio.gather(one(1, 0.05), one(2, 0.01)))\n',
      checks,
    );
    assert.equal(r.passed, true, JSON.stringify(r.checks));
  });
});
