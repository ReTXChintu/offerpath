// The Go plugin's harness (node --test plugins/go/deps/harness.test.mjs):
// pure parts first, then real runs through the Node helper and the pack, with
// only the variables the desktop passes on. Skipped without the pack
// (node scripts/playgrounds/build-packs.mjs go --install).
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { crashMessage, importsOf, packageOf, parseCompile, plan, raceReport, splitFiles } from '../harness/index.mjs';
import { hasPack, predictCode, startLab, stepFiles } from './run.mjs';

const red = (run) => run.checks.filter((c) => !c.ok);
const text = (run) => run.output.map((o) => o.text ?? o.lines.join('\n')).join('\n');

describe('the buffer', () => {
  it('is split into files that know their line in the buffer', () => {
    const files = splitFiles('// ==== file: main.go ====\npackage a\n// ==== file: money/money.go ====\npackage money\n');
    assert.deepEqual(files.map((f) => [f.name, f.line]), [['main.go', 2], ['money/money.go', 4]]);
    assert.deepEqual(splitFiles('package a\r\n')[0], { name: 'main.go', text: 'package a\n\n', line: 1 });
    assert.deepEqual(splitFiles('  \n'), []);
  });
  it('gives its package and imports, not the ones in comments', () => {
    assert.equal(packageOf('// package no\npackage yes // package no\n'), 'yes');
    assert.deepEqual(importsOf('package a\nimport "fmt"\nimport (\n\tm "math"\n\t// "os"\n\t_ "embed"\n)\n'), ['fmt', 'math', 'embed']);
  });
  it('is compiled in the order of its imports, and a cycle is named', () => {
    const file = (name, imports) => ({ name, line: 1, text: `package x\nimport (${imports.map((i) => `"${i}"`).join('\n')})\n` });
    const ok = plan([file('main.go', ['shop/a']), file('a/a.go', ['shop/b']), file('b/b.go', [])], 'shop');
    assert.deepEqual(ok.packages.map((p) => p.path), ['shop/b', 'shop/a', 'shop']);
    const cycle = plan([file('main.go', []), file('a/a.go', ['shop/b']), file('b/b.go', ['shop/a'])], 'shop');
    assert.match(cycle.error, /Import cycle: shop\/a → shop\/b → shop\/a/);
    assert.match(plan([file('../out.go', [])], 'shop').error, /not a Go file name/);
  });
});

describe('messages', () => {
  const files = [{ name: 'main.go' }];
  it('of the compiler, with their extra lines', () => {
    assert.deepEqual(parseCompile('step/main.go:5:2: cannot use x\n\thave int\n\twant string\nstep/lab_checks.go:7:1: undefined: F\n'), [
      { file: 'main.go', line: 5, message: 'cannot use x have int want string' },
      { file: 'lab_checks.go', line: 7, message: 'undefined: F' },
    ]);
  });
  it('of a program that ended by itself', () => {
    const at = '\n\ngoroutine 9 [running]:\nstep.F()\n\tstep/main.go:12 +0x1d\n';
    assert.equal(crashMessage(`panic: boom${at}`, 2, files), 'A goroutine panicked, and that ends the whole program: boom (your code, line 12)');
    assert.match(crashMessage(`fatal error: concurrent map writes${at}`, 2, files), /concurrent map writes.*\(your code, line 12\)/);
    assert.match(crashMessage(`runtime: goroutine stack exceeds 67108864-byte limit\nfatal error: stack overflow${at}`, 2, files), /keeps calling itself/);
    assert.match(crashMessage('', 1, files), /ended the program \(exit code 1\)/);
  });
  it('of the race detector', () => {
    const report = (a, b) => `==================\nWARNING: DATA RACE\nWrite at 0x00c0 by goroutine 8:\n  step.F()\n      step/${a} +0x44\n\nPrevious read at 0x00c0 by goroutine 7:\n  step.G()\n      step/${b} +0x2e\n\nGoroutine 8 (running) created at:\n  x()\n==================\n`;
    assert.match(raceReport(report('main.go:12', 'main.go:12'), files).message, /same line at the same time .*line 12/);
    assert.match(raceReport(report('main.go:12', 'main.go:20'), files).message, /writes \(your code, line 12\) while another reads the same memory \(your code, line 20\)/);
    assert.match(raceReport(report('main.go:12', 'lab_checks.go:3'), files).message, /writes \(your code, line 12\) while another reads the same memory, with/);
    assert.equal(raceReport('nothing', files), null);
  });
});

describe('real runs', { skip: hasPack ? false : 'the pack is not here (build-packs.mjs go --install)' }, () => {
  let lab;
  before(async () => {
    lab = await startLab();
  });
  after(() => lab?.stop());

  const F = {
    'checks.go':
      'package x\n\nimport "lab"\n\nfunc Checks() {\n\tlab.Check("F gives 3", func(t *lab.T) { t.Equal(F(), 3, "F()") })\n\tlab.Check("always green", func(t *lab.T) {})\n}\n',
  };
  const bubble = (json = '{}') => ({
    'checks.go': 'package x\n\nimport "lab"\n\nfunc Checks() {\n\tlab.Check("F", func(t *lab.T) { t.Bubble(func() { F() }) })\n}\n',
    'step.json': json,
  });

  it('a right answer, and what it printed', async () => {
    const r = await lab.check(F, 'package cart\n\nimport "fmt"\n\nfunc F() int {\n\tfmt.Println("hello")\n\treturn 3\n}\n');
    assert.equal(r.passed, true, JSON.stringify(r.checks));
    assert.match(text(r), /hello/);
  });
  it('a wrong one: expected and got, and the next check still runs', async () => {
    const r = await lab.check(F, 'package cart\n\nfunc F() int { return 4 }\n');
    assert.deepEqual(r.checks.map((c) => c.ok), [false, true]);
    assert.deepEqual([r.checks[0].message, r.checks[0].expected, r.checks[0].got], ['F()', '3', '4']);
  });
  it('compile errors at the learner’s own lines, with a word on Go’s strictness', async () => {
    const r = await lab.check(F, 'package cart\n\nimport "os"\n\nfunc F() int {\n\tx := 1\n\treturn "3"\n}\n');
    const all = r.checks.map((c) => c.message).join('\n');
    assert.match(all, /"os" imported and not used\. Go refuses.*\(your code, line 3\)/);
    assert.match(all, /declared and not used: x\. .*\(your code, line 6\)/);
    assert.match(all, /cannot use "3".*\(your code, line 7\)/);
  });
  it('a file’s name and the buffer’s line in a buffer with several files', async () => {
    const r = await lab.check(
      { ...F, 'step.json': '{ "module": "shop" }' },
      '// ==== file: main.go ====\npackage shop\n\nimport "shop/money"\n\nfunc F() int { return money.Three() }\n// ==== file: money/money.go ====\npackage money\n\nfunc Three() int { return x }\n',
    );
    assert.match(r.checks[0].message, /undefined: x \(money\/money\.go, line 10\)/);
    const panics = await lab.check(
      { ...F, 'step.json': '{ "module": "shop" }' },
      '// ==== file: main.go ====\npackage shop\n\nimport "shop/money"\n\nfunc F() int { return money.Three(nil) }\n// ==== file: money/money.go ====\npackage money\n\nfunc Three(m []int) int { return m[2] }\n',
    );
    assert.match(panics.checks[0].message, /index out of range.*\(money\/money\.go, line 10\)/);
  });
  it('code that doesn’t fit the checks, and a package that isn’t there', async () => {
    const r = await lab.check({ ...F, 'step.json': '{ "needs": "Write F." }' }, 'package cart\n');
    assert.equal(r.checks[0].label, 'Your code fits the checks');
    assert.match(r.checks[0].message, /^Write F\. The checks could not use your code: your code has no F\.$/);
    const other = await lab.check(F, 'package cart\n\nimport "github.com/a/b"\n\nfunc F() int { return b.X }\n');
    assert.match(other.checks[0].message, /"github\.com\/a\/b" can't be imported here.*line 3/);
  });
  it('an endless loop is stopped and named; the other checks still run', async () => {
    const r = await lab.check({ ...F, 'step.json': '{ "checkMs": 1000 }' }, 'package cart\n\nfunc F() int {\n\tfor {\n\t}\n}\n');
    assert.match(r.checks[0].message, /^Stopped after 1s\.\nA goroutine is still running \(your code, (line 4|in F)\)/);
    assert.equal(r.checks[1].ok, true);
    // A loop that does something: a line of it, or its function when every look caught the jump.
    const busy = await lab.check({ ...F, 'step.json': '{ "checkMs": 1000 }' }, 'package cart\n\nvar n int\n\nfunc F() int {\n\tfor {\n\t\tn++\n\t}\n}\n');
    assert.match(busy.checks[0].message, /still running \(your code, (line [67]|in F)\)/);
  });
  it('a panic, also in another goroutine; endless recursion; os.Exit', async () => {
    const a = await lab.check(F, 'package cart\n\nfunc F() int {\n\tvar m map[string]int\n\tm["a"] = 1\n\treturn 3\n}\n');
    assert.match(a.checks[0].message, /panicked: assignment to entry in nil map \(your code, line 5\)/);
    const b = await lab.check(F, 'package cart\n\nfunc F() int {\n\tc := make(chan int)\n\tgo func() { panic("boom") }()\n\treturn <-c\n}\n');
    assert.match(b.checks[0].message, /ends the whole program: boom \(your code, line 5\)/);
    const c = await lab.check(F, 'package cart\n\nfunc F() int { return F() + 1 }\n');
    assert.match(c.checks[0].message, /keeps calling itself and never stops \(your code, line 3\)/);
    const d = await lab.check(F, 'package cart\n\nimport "os"\n\nfunc F() int { os.Exit(4); return 3 }\n');
    assert.match(d.checks[0].message, /ended the program \(exit code 4\)/);
    for (const r of [a, b, c, d]) assert.equal(r.checks[1].ok, true);
  });
  it('too much memory', async () => {
    const r = await lab.check(F, 'package cart\n\nvar keep [][]byte\n\nfunc F() int {\n\tfor {\n\t\tkeep = append(keep, make([]byte, 1<<20))\n\t}\n}\n');
    assert.match(r.checks[0].message, /more than 256 MB of memory/);
  });
  it('a deadlock and a goroutine leak on the virtual clock, with the line that waits', async () => {
    const dead = await lab.check(bubble(), 'package cart\n\nfunc F() {\n\tc := make(chan int)\n\tc <- 1\n}\n');
    assert.match(dead.checks[0].message, /^Deadlock: .*\nA goroutine is waiting to send on a channel \(your code, line 5\)/);
    const leak = await lab.check(bubble(), 'package cart\n\nfunc F() {\n\tc := make(chan int)\n\tfor range 2 {\n\t\tgo func() {\n\t\t\tc <- 1\n\t\t}()\n\t}\n}\n');
    assert.match(leak.checks[0].message, /goroutine leak\.\n2 goroutines: each is waiting to send on a channel \(your code, line 7\)/);
    const late = await lab.check(bubble(), 'package cart\n\nimport "time"\n\nfunc F() { go time.Sleep(time.Minute) }\n');
    assert.equal(late.passed, true, 'a goroutine that ends later by itself is no leak');
  });
  it('a data race with both lines, only when the step asks for it, and none without one', async () => {
    const racy = 'package cart\n\nimport "sync"\n\nfunc F() {\n\tn := 0\n\tvar wg sync.WaitGroup\n\twg.Go(func() { n = 1 })\n\twg.Go(func() { n = 2 })\n\twg.Wait()\n\t_ = n\n}\n';
    const r = await lab.check(bubble('{ "race": true }'), racy);
    assert.match(r.checks[0].message, /^Data race: one goroutine writes \(your code, line [89]\) while another writes the same memory \(your code, line [89]\)/);
    assert.match(text(r), /The race detector's report/);
    assert.equal((await lab.check(bubble(), racy)).passed, true);
    const locked = racy.replace('n := 0', 'n := 0\n\tvar mu sync.Mutex').replace(/n = (\d)/g, 'mu.Lock(); n = $1; mu.Unlock()');
    assert.equal((await lab.check(bubble('{ "race": true }'), locked)).passed, true);
  });
  it('go vet as a note, or as a red check when the step asks for it', async () => {
    const code = 'package cart\n\nimport "fmt"\n\nfunc F() int {\n\tfmt.Printf("%d\\n", "x")\n\treturn 3\n}\n';
    const note = await lab.check({ ...F, 'step.json': '{}' }, code);
    assert.equal(note.passed, true);
    const strict = await lab.check({ ...F, 'step.json': '{ "vet": true }' }, code);
    assert.match(red(strict)[0].message, /wrong type string \(printf; your code, line 6\)/);
  });
  it('nothing of this computer in the messages', async () => {
    const r = await lab.check(F, 'package cart\n\nimport "os"\n\nfunc F() int {\n\t_, err := os.Open("missing.txt")\n\tpanic(err)\n}\n');
    assert.doesNotMatch(JSON.stringify(r), /Users|plugins[\\/]+go|runs[\\/]+run-/);
  });
  it('a helper stopped in the middle of a run', async () => {
    const other = await startLab();
    const run = other.check({ ...F, 'step.json': '{ "checkMs": 30000 }' }, 'package cart\n\nfunc F() int {\n\tfor {\n\t}\n}\n');
    await new Promise((r) => setTimeout(r, 6000));
    await other.stop();
    const r = await run.catch(() => null);
    assert.ok(r === null || r.passed === false);
  });

  // The predict steps' own code, run by the real compiler.
  const main = (code) => (/^package/m.test(code) ? code : `package main\n\nimport "fmt"\n\n${/func main/.test(code) ? code : `func main() {\n${code}}\n`}`);
  const printed = async (key, json = '{}') => {
    const r = await lab.check(
      { 'checks.go': 'package x\n\nimport "lab"\n\nfunc Checks() { lab.Check("runs", func(t *lab.T) { t.Info("%s", lab.Output(main)) }) }\n', 'step.json': json },
      main(predictCode(key)),
    );
    assert.equal(r.passed, true, `${key}: ${JSON.stringify(r.checks)}`);
    return r.checks[0].info.trim().replace(/ +$/gm, '');
  };
  it('the predict steps print what they teach', async () => {
    assert.equal(await printed('types/zero-values'), 'true 0 true 0 3');
    assert.equal(await printed('slices-maps/append-aliasing'), '[a b X d] 3 4');
    assert.equal(await printed('strings/bytes-and-runes'), '4 false\n0n 1é 3!');
    assert.equal(await printed('functions/defer-order'), 'c 2\nb 2\na 1');
    assert.equal(await printed('structs/receivers'), '1 1 2');
    assert.equal(await printed('goroutines/channel-states'), '1 2 0 false');
  });
  it('the predict steps about the compiler are right', async () => {
    const start = await lab.check(F, predictCode('start/this-lab'));
    assert.match(red(start).map((c) => c.message).join('\n'), /declared and not used: total[\s\S]*"os" imported and not used|"os" imported and not used[\s\S]*declared and not used: total/);
    const store = await lab.check(F, `package main\n\n${predictCode('interfaces/implicit')}`);
    assert.equal(red(store).length, 1, 'only call B is refused');
    assert.match(red(store)[0].message, /method Save has pointer receiver/);
    const escape = await lab.check(
      { 'checks.go': 'package x\n\nimport "lab"\n\nfunc Checks() { lab.Check("ok", func(t *lab.T) { t.Equal(a()+b().X, 4, "sum") }) }\n', 'step.json': '{ "escapes": true }' },
      `package main\n\n${predictCode('memory/escape')}`,
    );
    assert.equal(escape.passed, true);
    const moved = text(escape).split('\n').filter((l) => /moved to heap: p/.test(l));
    assert.deepEqual(moved.map((l) => /line (\d+)/.exec(l)[1]), ['12'], 'p moves to the heap in b only');
  });
  it('check-then-act: both withdrawals succeed, and the race detector is silent', async () => {
    const account =
      'package bank\n\nimport "sync"\n\ntype Account struct {\n\tmu sync.Mutex\n\tn  int\n}\n\nfunc (a *Account) Balance() int { a.mu.Lock(); defer a.mu.Unlock(); return a.n }\nfunc (a *Account) Set(n int) { a.mu.Lock(); defer a.mu.Unlock(); a.n = n }\n\n';
    const r = await lab.check(
      {
        'step.json': '{ "race": true, "checkMs": 20000 }',
        'checks.go':
          'package x\n\nimport (\n\t"lab"\n\t"sync"\n\t"sync/atomic"\n)\n\nfunc Checks() {\n\tlab.Check("both", func(t *lab.T) {\n\t\tfor range 200000 {\n\t\t\tacc := &Account{n: 100}\n\t\t\tvar ok atomic.Int32\n\t\t\tvar wg sync.WaitGroup\n\t\t\tfor range 2 {\n\t\t\t\twg.Go(func() { if Withdraw(acc, 80) { ok.Add(1) } })\n\t\t\t}\n\t\t\twg.Wait()\n\t\t\tif ok.Load() == 2 {\n\t\t\t\treturn\n\t\t\t}\n\t\t}\n\t\tt.Fatalf("never")\n\t})\n}\n',
      },
      account + predictCode('sync/check-then-act'),
    );
    assert.equal(r.passed, true, JSON.stringify(r.checks));
  });
  it('a test the learner writes: a panic in it counts as catching the mistake', async () => {
    const { extra, starter } = stepFiles('testing/table-tests');
    const r = await lab.check(extra, starter.replace('t.Errorf("Fee(%d, %t, %t) = %d, want %d", tt.total, tt.city, tt.express, got, tt.want)', 'panic("wrong")'));
    assert.equal(r.checks.find((c) => /a city costs/.test(c.label)).ok, true, JSON.stringify(r.checks));
  });
});
