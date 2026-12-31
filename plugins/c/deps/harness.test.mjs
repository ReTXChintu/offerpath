// Tests for the C plugin's harness, through the real Node helper with the real
// pack (the pinned Zig as clang and wasm-ld), as the desktop runs a check:
//
//   node scripts/playgrounds/build-packs.mjs c --install
//   node --test plugins/c/deps/harness.test.mjs
//
// (In deps/, so the app doesn't ship it with the plugin's files.)
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

import { codeOnly, parseDiagnostics, reachesOutside, splitFiles } from '../harness/index.mjs';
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

const HEAD = '#include "main.c"\n#include "lab.h"\n';

let helper;
const run = (code, checks, extra = {}) =>
  helper.run({
    root,
    content: root,
    harness: 'harness/index.mjs',
    timeoutMs: 30000,
    memoryMb: 256,
    setupTimeoutMs: 120000,
    step: { id: 't', key: 'test/t', title: 'T', check: { type: 'lib' }, extra: { 'checks.c': checks, ...extra } },
    code,
  });
const red = (r) => r.checks.find((c) => !c.ok);

describe('c harness: the pieces', () => {
  it('splits a buffer into files that keep the buffer’s line numbers', () => {
    const one = splitFiles('int x;\n', 'c');
    assert.deepEqual(one, { files: [{ name: 'main.c', text: 'int x;\n' }], split: false });
    const two = splitFiles('// ==== file: a.h ====\nint a;\n\n// ==== file: a.c ====\n#include "a.h"\n', 'c');
    assert.equal(two.split, true);
    assert.deepEqual(two.files.map((f) => f.name), ['a.h', 'a.c']);
    assert.match(two.files[0].text, /^#line 2 "a\.h"\nint a;/);
    assert.match(two.files[1].text, /^#line 5 "a\.c"\n#include "a\.h"/);
  });

  it('reads clang’s and the linker’s messages', () => {
    const found = parseDiagnostics(
      [
        'In file included from checks.c:1:',
        "./main.c:3:10: error: use of undeclared identifier 'x'",
        '    3 |   return x;',
        '      |          ^',
        "D:\\a b\\include\\c++/vector:12:3: warning: something [-Wsomething]",
        'wasm-ld: error: main.c.o: undefined symbol: helper',
        '1 error generated.',
      ].join('\n'),
    );
    assert.deepEqual(
      found.map((d) => [d.file, d.line, d.severity]),
      [
        ['main.c', 3, 'error'],
        ['vector', 12, 'warning'],
        ['', 0, 'error'],
      ],
    );
    assert.deepEqual(found[0].snippet, ['    3 |   return x;', '      |          ^']);
    assert.equal(found[2].message, 'main.c.o: undefined symbol: helper');
  });

  it('looks at code without comments and strings', () => {
    assert.equal(codeOnly('int a; // free(p)\nchar *s = "free(p)"; /* free */ free(q);').includes('free(p)'), false);
    assert.match(codeOnly('/* x */ free(q);'), /free\(q\)/);
  });

  it('refuses code that would make the compiler read other files', () => {
    assert.equal(reachesOutside('#include <stdio.h>\n#include "counter.h"\n#include <sys/types.h>\nint x; // #include "C:/secret"\n'), null);
    assert.equal(reachesOutside('#include "C:/Users/me/.env"\n'), '#include "C:/Users/me/.env"');
    assert.equal(reachesOutside('  #  include "../../plugin.json"\n'), '#include "../../plugin.json"');
    assert.equal(reachesOutside('#include "/etc/passwd"\n'), '#include "/etc/passwd"');
    assert.equal(reachesOutside('#define P "C:/x"\n#include P\n'), '#include P');
    assert.equal(reachesOutside('%:include "\\\\server\\share"\n'), '#include "\\\\server\\share"');
    assert.equal(reachesOutside('??=inc\\\nlude "/x"\n'), '#include "/x"');
    assert.equal(reachesOutside('const char data[] = {\n#embed "main.c"\n};\n'), '#embed "main.c"');
    assert.equal(reachesOutside('__asm__(".incbin \\"C:/x\\"");\n'), '__asm__');
    assert.equal(reachesOutside('const char *s = "asm is a word";\n'), null);
  });
});

describe('c harness', { timeout: 600_000 }, () => {
  before(async () => {
    assert.ok(
      existsSync(join(root, 'pack-data', 'zig', ZIG_BINARY)),
      'Build the pack first: node scripts/playgrounds/build-packs.mjs c --install',
    );
    helper = await startHelper({ node: pinnedNode(), roots: [root] });
  });
  after(() => helper?.stop());

  it('passes a right answer, one line per CHECK, in order', { timeout: 120_000 }, async () => {
    const r = await run(
      'int add(int a, int b) { return a + b; }\n',
      `${HEAD}CHECK("2 + 3 is 5") { EXPECT_INT(add(2, 3), 5); }\nCHECK("-1 + 1 is 0") { EXPECT_INT(add(-1, 1), 0); }\n`,
    );
    assert.equal(r.passed, true, JSON.stringify(r.checks));
    assert.deepEqual(r.checks.map((c) => c.label), ['2 + 3 is 5', '-1 + 1 is 0']);
  });

  it('shows expected and got, and goes on with the next check', { timeout: 120_000 }, async () => {
    const r = await run(
      'int add(int a, int b) { return a - b; }\nconst char *name(void) { return "c"; }\n',
      `${HEAD}CHECK("adds") { EXPECT_INT(add(2, 3), 5, "add(2, 3)"); }\nCHECK("name") { EXPECT_STR(name(), "c"); }\n`,
    );
    assert.equal(r.passed, false);
    assert.deepEqual(r.checks.map((c) => c.ok), [false, true]);
    assert.equal(r.checks[0].expected, '5');
    assert.equal(r.checks[0].got, '-1');
    assert.equal(r.checks[0].message, 'add(2, 3)');
  });

  it('points a compile error at the learner’s line', { timeout: 120_000 }, async () => {
    const r = await run('int add(int a, int b) {\n  int sum = a + b\n  return sum;\n}\n', `${HEAD}CHECK("adds") { EXPECT_INT(add(2, 3), 5); }\n`);
    assert.equal(r.passed, false);
    assert.equal(r.checks[0].label, 'Your code compiles');
    assert.match(r.checks[0].message, /^line 2: expected ';'/);
    const shown = r.output.find((o) => o.tone === 'error').text;
    assert.match(shown, /line 2: error: expected ';'/);
    assert.doesNotMatch(shown, /[A-Za-z]:\\|\/pack-data\//, 'no paths of this computer');
  });

  it('says what the checks need when a function is missing', { timeout: 120_000 }, async () => {
    const r = await run('int sum(int a, int b) { return a + b; }\n', `${HEAD}CHECK("adds") { EXPECT_INT(add(2, 3), 5); }\n`);
    assert.equal(r.checks[0].label, 'Your code compiles');
    assert.match(r.checks[0].message, /The checks use add, but your code does not have it/);
  });

  it('shows warnings without failing the run', { timeout: 120_000 }, async () => {
    const r = await run('#include <stdio.h>\nint show(int n) { printf("%s\\n", n); return 1; }\nint one(void) { return 1; }\n', `${HEAD}CHECK("one") { EXPECT_INT(one(), 1); }\n`);
    assert.equal(r.passed, true, JSON.stringify(r.checks));
    assert.match(r.output.find((o) => o.tone === 'info').text, /line 2: warning: format specifies type 'char \*'/);
  });

  it('reports a leak with the line that allocated it', { timeout: 120_000 }, async () => {
    const r = await run(
      '#include <stdlib.h>\nint work(void) {\n  int *p = malloc(40);\n  p[0] = 1;\n  return p[0];\n}\n',
      `${HEAD}CHECK("works") { EXPECT_INT(work(), 1); }\n`,
    );
    assert.equal(r.passed, false);
    assert.match(red(r).message, /Memory leak: 40 bytes allocated at line 3 with malloc were never freed/);
  });

  it('does not call memory a leak while a global still points to it', { timeout: 120_000 }, async () => {
    const r = await run(
      '#include <stdlib.h>\nstatic int *cache;\nint work(void) {\n  if (!cache) cache = malloc(40);\n  cache[0] = 7;\n  return cache[0];\n}\n',
      `${HEAD}CHECK("works") { EXPECT_INT(work(), 7); }\n`,
    );
    assert.equal(r.passed, true, JSON.stringify(r.checks));
  });

  it('reports a double free with all three lines', { timeout: 120_000 }, async () => {
    const r = await run('#include <stdlib.h>\nvoid twice(void) {\n  char *p = malloc(16);\n  free(p);\n  free(p);\n}\n', `${HEAD}CHECK("frees") { twice(); }\n`);
    assert.match(red(r).message, /Double free at line 5: the 16-byte block allocated at line 3 was already freed at line 4/);
    assert.match(red(r).message, /Noticed in `twice`/);
  });

  it('reports a free of something that never came from malloc', { timeout: 120_000 }, async () => {
    const r = await run('#include <stdlib.h>\nvoid bad(void) {\n  int local = 1;\n  int *p = &local;\n  free(p);\n}\n', `${HEAD}CHECK("frees") { bad(); }\n`);
    assert.match(red(r).message, /Invalid free\(\) at line 5: this pointer did not come from malloc: it points into the stack/);
  });

  it('reports a write past a block, at the copy and at the free', { timeout: 120_000 }, async () => {
    const copy = await run(
      '#include <stdlib.h>\n#include <string.h>\nchar *dup(const char *s) {\n  char *out = malloc(strlen(s));\n  strcpy(out, s);\n  return out;\n}\n',
      `${HEAD}CHECK("copies") { char *s = dup("hello"); EXPECT_STR(s, "hello"); free(s); }\n`,
    );
    assert.match(red(copy).message, /Heap buffer overflow: strcpy writes 6 bytes, but only 5 are left in the 5-byte block allocated at line 4/);
    const loop = await run(
      '#include <stdlib.h>\nint *range(int n) {\n  int *a = malloc(n);\n  for (int i = 0; i < n; i++) a[i] = i;\n  return a;\n}\n',
      `${HEAD}CHECK("fills") { int *a = range(3); free(a); }\n`,
    );
    assert.match(red(loop).message, /Heap buffer overflow: your code wrote 9 bytes past the end of the 3-byte block allocated at line 3/);
  });

  it('reports a write after free', { timeout: 120_000 }, async () => {
    const r = await run('#include <stdlib.h>\nint late(void) {\n  int *p = malloc(sizeof *p);\n  free(p);\n  *p = 9;\n  return 1;\n}\n', `${HEAD}CHECK("late") { EXPECT_INT(late(), 1); }\n`);
    assert.match(red(r).message, /Use after free: your code wrote to the 4-byte block allocated at line 3 after it was freed at line 4/);
  });

  it('reports undefined behaviour with its line', { timeout: 120_000 }, async () => {
    const r = await run(
      'int next(int x) { return x + 1; }\nint at(int i) { int a[4] = {1, 2, 3, 4}; return a[i]; }\nint read(int *p) { return *p; }\nunsigned bit(int n) { return 1 << n; }\n',
      `${HEAD}#include <limits.h>\nCHECK("overflow") { EXPECT_INT(next(INT_MAX), 0); }\nCHECK("index") { EXPECT_INT(at(4), 0); }\nCHECK("null") { EXPECT_INT(read(NULL), 0); }\nCHECK("shift") { EXPECT_UINT(bit(32), 0); }\n`,
    );
    const messages = r.checks.map((c) => c.message);
    assert.match(messages[0], /Undefined behaviour at line 1: signed integer overflow: 2147483647 \+ 1 cannot be represented in type 'int'/);
    assert.match(messages[1], /Undefined behaviour at line 2: index 4 is out of bounds for type 'int\[4\]'/);
    assert.match(messages[2], /Undefined behaviour at line 3: load of a null pointer of type 'int'/);
    assert.match(messages[3], /Undefined behaviour at line 4: shift by 32 bits, but type 'int' has only 32 bits/);
  });

  it('stops an endless loop and still runs the checks after it', { timeout: 120_000 }, async () => {
    const started = Date.now();
    const r = await run(
      'void spin(void) { for (;;) {} }\nint one(void) { return 1; }\n',
      `${HEAD}CHECK("before") { EXPECT_INT(one(), 1); }\nCHECK("spins") { spin(); }\nCHECK("after") { EXPECT_INT(one(), 1); }\n`,
      { 'lab.json': '{ "limitMs": 1000 }' },
    );
    assert.deepEqual(r.checks.map((c) => c.ok), [true, false, true]);
    assert.match(r.checks[1].message, /Stopped after 1 seconds\. Is there an endless loop/);
    assert.ok(Date.now() - started < 20_000, 'stopped well before the helper limit');
  });

  it('survives a crash in one check: deep recursion, a wild pointer, abort', { timeout: 120_000 }, async () => {
    const r = await run(
      '#include <assert.h>\n#include <stdlib.h>\nint deep(int n) { return deep(n + 1) + 1; }\nint wild(void) { int *p = (int *)0x7ffffff0; return *p; }\nvoid check_positive(int n) { assert(n > 0); }\nint one(void) { return 1; }\n',
      `${HEAD}CHECK("deep") { EXPECT_INT(deep(0), 0); }\nCHECK("wild") { EXPECT_INT(wild(), 0); }\nCHECK("assert") { check_positive(-1); }\nCHECK("fine") { EXPECT_INT(one(), 1); }\n`,
    );
    assert.deepEqual(r.checks.map((c) => c.ok), [false, false, false, true]);
    assert.match(r.checks[0].message, /Stack overflow \(in `deep`\)/);
    assert.match(r.checks[1].message, /read or wrote memory far outside the program \(in `wild`\)/);
    assert.match(r.checks[2].message, /An assert in the code failed: Assertion failed: n > 0/);
  });

  it('collects what the code prints, per check', { timeout: 120_000 }, async () => {
    const r = await run('#include <stdio.h>\nint hello(void) { printf("hello\\n"); fprintf(stderr, "careful\\n"); return 1; }\n', `${HEAD}CHECK("prints") { EXPECT_INT(hello(), 1); }\n`);
    assert.equal(r.passed, true);
    assert.deepEqual(r.output.find((o) => o.type === 'logs').lines, ['── prints ──', 'hello', '[stderr] careful']);
  });

  it('is a sandbox: no files, no environment, no way out', { timeout: 120_000 }, async () => {
    const r = await run(
      '#include <stdio.h>\n#include <stdlib.h>\nint opens(const char *path) { FILE *f = fopen(path, "r"); if (f) fclose(f); return f != NULL; }\nint writes(void) { FILE *f = fopen("stolen.txt", "w"); if (f) fclose(f); return f != NULL; }\nint has_env(void) { return getenv("PATH") != NULL || getenv("USERPROFILE") != NULL; }\n',
      `${HEAD}CHECK("no files") { EXPECT_INT(opens("C:/Windows/win.ini"), 0); EXPECT_INT(opens("/etc/passwd"), 0); EXPECT_INT(opens("../../plugin.json"), 0); EXPECT_INT(writes(), 0); }\nCHECK("no environment") { EXPECT_INT(has_env(), 0); }\n`,
    );
    assert.equal(r.passed, true, JSON.stringify(r.checks));
  });

  it('does not compile code that includes a file from outside the step', { timeout: 120_000 }, async () => {
    const r = await run('#include "../../plugin.json"\nint one(void) { return 1; }\n', `${HEAD}CHECK("one") { EXPECT_INT(one(), 1); }\n`);
    assert.equal(r.passed, false);
    assert.equal(r.checks.length, 1);
    assert.match(r.checks[0].message, /#include "\.\.\/\.\.\/plugin\.json" is not available in this lab/);
  });

  it('caps memory: malloc returns NULL long before the computer notices', { timeout: 120_000 }, async () => {
    const r = await run(
      '#include <stdlib.h>\nint megabytes(void) {\n  int n = 0;\n  while (n < 4000 && malloc(1024 * 1024)) n++;\n  return n;\n}\n',
      `${HEAD}CHECK("stops") { int n = megabytes(); EXPECT(n > 20 && n < 128, "between 20 and 128 MB"); }\n`,
    );
    assert.equal(r.checks[0].ok, false, 'the megabytes are leaked, so the check is red');
    assert.match(r.checks[0].message, /Memory leak/);
    assert.match(r.output.map((o) => o.text ?? '').join('\n'), /The checked heap is out of memory/);
  });

  it('compiles a buffer of several files and reports the buffer’s lines', { timeout: 120_000 }, async () => {
    const good = '// ==== file: counter.h ====\n#ifndef COUNTER_H\n#define COUNTER_H\nextern int total;\nint next(void);\n#endif\n// ==== file: counter.c ====\n#include "counter.h"\nint total = 0;\nint next(void) { return ++total; }\n';
    const checks = '#include "counter.h"\n#include "lab.h"\nCHECK("counts") { EXPECT_INT(next(), 1); EXPECT_INT(next(), 2); EXPECT_INT(total, 2); }\n';
    const ok = await run(good, checks);
    assert.equal(ok.passed, true, JSON.stringify(ok.checks));
    const bad = await run(good.replace('return ++total;', 'return ++totl;'), checks);
    assert.equal(bad.checks[0].label, 'Your code compiles');
    assert.match(bad.checks[0].message, /^line 10: use of undeclared identifier 'totl'/);
    const twice = await run(good.replace('extern int total;', 'int total;').replace('int total = 0;', 'int total = 5;'), checks);
    assert.equal(twice.checks[0].label, 'Your code links');
    assert.match(twice.checks[0].message, /duplicate symbol: total.*defined in two files, or in a header/s);
  });

  it('applies the step’s rules to the code', { timeout: 120_000 }, async () => {
    const rules = JSON.stringify([{ pattern: '\\bstrcpy\\s*\\(', absent: true, label: 'No strcpy', message: 'Use a bounded copy.' }]);
    const r = await run(
      '#include <string.h>\n// strcpy(dst, src) is what we avoid\nint len(const char *s) { char b[8]; strcpy(b, s); return (int)strlen(b); }\n',
      `${HEAD}CHECK("len") { EXPECT_INT(len("abc"), 3); }\n`,
      { 'rules.json': rules },
    );
    assert.deepEqual(r.checks.map((c) => [c.label, c.ok]), [['No strcpy', false], ['len', true]]);
    assert.equal(r.checks[0].message, 'Use a bounded copy.');
  });
});
