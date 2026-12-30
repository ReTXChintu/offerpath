// Tests for the C++ plugin's harness, through the real Node helper with the
// real pack (the pinned Zig as clang and wasm-ld, libc++ with exceptions):
//
//   node scripts/playgrounds/build-packs.mjs cpp --install
//   node --test plugins/cpp/deps/harness.test.mjs
//
// The harness is a copy of the C plugin's (plugins/c/deps/harness.test.mjs
// tests what they share); these are the C++ parts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

import { ZIG_BINARY } from '../harness/toolchain.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');

/** The pinned Node build-packs.mjs downloaded, else this one. */
function pinnedNode() {
  const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
  const build = pin.builds[`${process.platform}-${process.arch}`];
  const bin = build && join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${process.platform}-${process.arch}`, build.binary);
  return bin && existsSync(bin) ? bin : process.execPath;
}

const HEAD = '#include "main.cpp"\n#include "lab.h"\n';

let helper;
const run = (code, checks, extra = {}) =>
  helper.run({
    root,
    content: root,
    harness: 'harness/index.mjs',
    timeoutMs: 60000,
    memoryMb: 256,
    setupTimeoutMs: 180000,
    step: { id: 't', key: 'test/t', title: 'T', check: { type: 'lib' }, extra: { 'checks.cpp': checks, ...extra } },
    code,
  });
const red = (r) => r.checks.find((c) => !c.ok);

describe('cpp harness', { timeout: 900_000 }, () => {
  before(async () => {
    assert.ok(
      existsSync(join(root, 'pack-data', 'zig', ZIG_BINARY)) && existsSync(join(root, 'pack-data', 'sysroot', 'lib', 'libc++.a')),
      'Build the pack first: node scripts/playgrounds/build-packs.mjs cpp --install',
    );
    helper = await startHelper({ node: pinnedNode(), roots: [root] });
  });
  after(() => helper?.stop());

  it('is the same harness as the C plugin’s', () => {
    const r = spawnSync(process.execPath, [join(repo, 'scripts', 'playgrounds', 'c-toolchain', 'sync-harness.mjs'), '--check'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  });

  it('passes a right answer and compares strings and vectors', { timeout: 300_000 }, async () => {
    const r = await run(
      '#include <string>\n#include <vector>\nstd::string greet(const std::string& name) { return "hi " + name; }\nstd::vector<int> evens(int n) { std::vector<int> v; for (int i = 0; i < n; i += 2) v.push_back(i); return v; }\n',
      `${HEAD}CHECK("greets") { EXPECT_EQ(greet("Asha"), std::string("hi Asha")); }\nCHECK("evens") { EXPECT_EQ(evens(6), std::vector<int>({0, 2, 5})); }\n`,
    );
    assert.deepEqual(r.checks.map((c) => c.ok), [true, false]);
    assert.equal(r.checks[1].expected, '[0, 2, 5]');
    assert.equal(r.checks[1].got, '[0, 2, 4]');
  });

  it('runs real exceptions: caught, thrown by the library, and escaping', { timeout: 300_000 }, async () => {
    const r = await run(
      '#include <stdexcept>\n#include <string>\n#include <vector>\nstruct Guard { int* count; ~Guard() { ++*count; } };\nvoid fail(int* count) { Guard g{count}; throw std::runtime_error("boom"); }\nint third(const std::vector<int>& v) { return v.at(3); }\nint number(const std::string& s) { return std::stoi(s); }\n',
      `${HEAD}CHECK("unwinds") { int n = 0; EXPECT_THROWS(fail(&n), std::runtime_error); EXPECT_EQ(n, 1); }\nCHECK("library throws") { EXPECT_THROWS(third({1, 2}), std::out_of_range); EXPECT_THROWS(number("abc"), std::invalid_argument); EXPECT_EQ(number("42"), 42); }\nCHECK("escapes") { EXPECT_EQ(third({1, 2}), 0); }\nCHECK("wrong type") { EXPECT_THROWS(third({1, 2}), std::invalid_argument); }\n`,
    );
    assert.deepEqual(r.checks.map((c) => c.ok), [true, true, false, false]);
    assert.match(r.checks[2].message, /Your code threw std::out_of_range \("vector"\) and nothing caught it/);
    assert.equal(r.checks[3].expected, 'an exception of type std::invalid_argument');
    assert.equal(r.checks[3].got, 'std::out_of_range');
  });

  it('lets libc++ stop an index or an iterator that is out of range', { timeout: 300_000 }, async () => {
    const r = await run(
      '#include <algorithm>\n#include <vector>\nint at(const std::vector<int>& v, int i) { return v[i]; }\nint past(const std::vector<int>& v) { return *v.end(); }\nvoid order(std::vector<int>& v) { std::sort(v.begin(), v.end(), [](int a, int b) { return a <= b; }); }\n',
      `${HEAD}CHECK("index") { EXPECT_EQ(at({1, 2}, 5), 0); }\nCHECK("end") { EXPECT_EQ(past({1, 2}), 0); }\nCHECK("comparator") { std::vector<int> v{3, 1, 2, 2, 5, 4, 4, 1}; order(v); EXPECT_EQ(v.size(), std::size_t{8}); }\n`,
    );
    assert.match(r.checks[0].message, /The standard library stopped your code: vector\[\] index out of bounds.*Noticed in `at`/);
    assert.match(r.checks[1].message, /Attempt to dereference an iterator at the end/);
    assert.match(r.checks[2].message, /Comparator does not induce a strict weak ordering/);
  });

  it('knows new from new[] and finds a leaked new', { timeout: 300_000 }, async () => {
    const r = await run(
      'struct Node { int value; Node* next; };\nvoid mismatch() { int* a = new int[4]; delete a; }\nint leak() { Node* n = new Node{7, nullptr}; return n->value; }\nint fine() { Node* n = new Node{7, nullptr}; int v = n->value; delete n; return v; }\n',
      `${HEAD}CHECK("mismatch") { mismatch(); }\nCHECK("leak") { EXPECT_EQ(leak(), 7); }\nCHECK("fine") { EXPECT_EQ(fine(), 7); EXPECT_ALL_FREED(); }\n`,
    );
    assert.deepEqual(r.checks.map((c) => c.ok), [false, false, true]);
    assert.match(r.checks[0].message, /Mismatched release: memory from new\[\] \(16 bytes\) is released with delete/);
    assert.match(r.checks[1].message, /Memory leak: 8 bytes allocated with new were never deleted.*allocated in `leak`/);
  });

  it('finds a cycle of shared_ptrs that nothing holds any more', { timeout: 300_000 }, async () => {
    const code = '#include <memory>\nstruct Node { std::shared_ptr<Node> other; };\nvoid cycle() { auto a = std::make_shared<Node>(); auto b = std::make_shared<Node>(); a->other = b; b->other = a; }\n';
    const r = await run(code, `${HEAD}CHECK("cycle") { cycle(); }\n`);
    assert.match(red(r).message, /Memory leak: 2 blocks .* were never deleted/);
    const weak = await run(code.replace('std::shared_ptr<Node> other;', 'std::weak_ptr<Node> other;'), `${HEAD}CHECK("cycle") { cycle(); EXPECT_ALL_FREED(); }\n`);
    assert.equal(weak.passed, true, JSON.stringify(weak.checks));
  });

  it('reads memory after free as an obvious pattern', { timeout: 300_000 }, async () => {
    const r = await run(
      '#include <vector>\nint stale() { std::vector<int> v{1, 2, 3}; int& first = v[0]; v.push_back(4); v.push_back(5); return first; }\n',
      `${HEAD}CHECK("stale") { EXPECT_EQ(stale(), 1); }\n`,
    );
    assert.equal(red(r).got, '-572662307', '0xDDDDDDDD, the pattern of freed memory');
  });

  it('points a compile error at the learner’s line, without this computer’s paths', { timeout: 300_000 }, async () => {
    const r = await run('#include <string>\nstd::string name() {\n  return 42;\n}\n', `${HEAD}CHECK("name") { EXPECT_EQ(name(), std::string("x")); }\n`);
    assert.equal(r.checks[0].label, 'Your code compiles');
    assert.match(r.checks[0].message, /^line 3: no viable conversion from returned value of type 'int' to function return type 'std::string'/);
  });

  it('tells whether an expression compiles (COMPILES)', { timeout: 300_000 }, async () => {
    const r = await run(
      'class Account {\n public:\n  long balance() const { return cents_; }\n  void deposit(long c) { cents_ += c; }\n private:\n  long cents_ = 0;\n};\n',
      `${HEAD}CHECK("const") { EXPECT(COMPILES(const Account&, it.balance()), "balance() is const"); EXPECT(!COMPILES(const Account&, it.deposit(1)), "deposit() is not const"); }\n`,
    );
    assert.equal(r.passed, true, JSON.stringify(r.checks));
  });
});
