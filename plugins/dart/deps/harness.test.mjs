// Tests for the Dart plugin's harness: finding the SDK, the error parsers,
// and real checks through the real Node helper, as the desktop runs them:
//
//   node scripts/playgrounds/build-packs.mjs dart --install
//   node --test plugins/dart/deps/harness.test.mjs
//
// (In deps/, so the app doesn't ship it with the plugin's files.) The runs
// need a Dart SDK (3.0 or newer, its own or Flutter's); without one that
// suite is skipped, like `plugins:verify` does. The rest runs anywhere.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

import { check, parseAnalyze, parseCompile } from '../harness/index.mjs';
import { FLUTTER_NOT_READY, NEEDS_DART, findDart } from '../harness/sdk.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');
const WIN = process.platform === 'win32';
const EXE = WIN ? '.exe' : '';

/** The pinned Node build-packs.mjs downloaded, else this one. */
function pinnedNode() {
  const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
  const build = pin.builds[`${process.platform}-${process.arch}`];
  const bin =
    build &&
    join(
      repo,
      '.cache',
      'playground-packs',
      `node-v${pin.version}-${process.platform}-${process.arch}`,
      build.binary,
    );
  return bin && existsSync(bin) ? bin : process.execPath;
}

const dart = findDart();

const CHECKS = `import 'dart:async';
import 'dart:io';
import 'lab.dart';
import 'main.dart';

void checks() {
  check('add(2, 3) is 5', () {
    expect(add(2, 3), 5, 'add(2, 3)');
  });
  check('totals of [1, 2, 3]', () {
    expect(totals([1, 2, 3]), {'sum': 6, 'max': 3}, 'totals([1, 2, 3])');
  });
  check('later waits 300 ms (virtual time)', () {
    fakeAsync((time) {
      final got = <int>[];
      later(300, () => got.add(1));
      time.elapse(const Duration(milliseconds: 299));
      expect(got, [], 'after 299 ms');
      time.elapse(const Duration(milliseconds: 1));
      expect(got, [1], 'after 300 ms');
    });
  });
  check('slow() gives 42 and prints once', () async {
    expect(await slow(), 42, 'slow()');
    expect(printed(), ['working'], 'printed');
  });
  check('the network is off', () {
    expectThrows<UnsupportedError>(() => HttpClient(), 'HttpClient()');
  });
}
`;
const HEAD = "import 'dart:async';\n";
const ADD = 'int add(int a, int b) => a + b;\n';
const TOTALS =
  "Map<String, int> totals(List<int> xs) => {'sum': xs.fold(0, (a, b) => a + b), 'max': xs.reduce((a, b) => a > b ? a : b)};\n";
const LATER = 'void later(int ms, void Function() f) { Timer(Duration(milliseconds: ms), f); }\n';
const SLOW =
  "Future<int> slow() async { print('working'); await Future<void>.delayed(const Duration(milliseconds: 10)); return 42; }\n";
const RIGHT = HEAD + ADD + TOTALS + LATER + SLOW;

const step = (extra = {}) => ({
  id: 't',
  key: 'test/t',
  title: 'T',
  check: { type: 'lib' },
  extra: { 'checks.dart': CHECKS, 'runner.json': '{"checkMs":1500}', ...extra },
});

describe('finding Dart', () => {
  let dir;
  /** A folder that looks like an SDK: bin/dart and a version file. */
  const fakeSdk = (at, version) => {
    mkdirSync(join(at, 'bin'), { recursive: true });
    writeFileSync(join(at, 'bin', `dart${EXE}`), '');
    writeFileSync(join(at, 'version'), `${version}\n`);
    return join(at, 'bin');
  };
  /** Flutter's bin: wrapper scripts, and its Dart SDK in cache/ once it has run. */
  const fakeFlutter = (at, version) => {
    mkdirSync(join(at, 'bin'), { recursive: true });
    for (const f of WIN ? ['flutter.bat', 'dart.bat'] : ['flutter', 'dart'])
      writeFileSync(join(at, 'bin', f), '');
    if (version) fakeSdk(join(at, 'bin', 'cache', 'dart-sdk'), version);
    return join(at, 'bin');
  };
  const find = (...dirs) => findDart({ PATH: dirs.join(delimiter) }, { guess: false });

  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'offerpath-dart-'));
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  it('finds a Dart SDK on PATH', () => {
    const bin = fakeSdk(join(dir, 'dart-sdk'), '3.4.1');
    const found = find(join(dir, 'nothing-here'), bin);
    assert.equal(found.ok, true);
    assert.equal(found.version, '3.4.1');
    assert.equal(found.via, 'dart');
    assert.equal(found.dart, join(dir, 'dart-sdk', 'bin', `dart${EXE}`));
    assert.equal(found.vm, null);
  });

  it('finds the Dart inside Flutter when only Flutter is on PATH', () => {
    const bin = fakeFlutter(join(dir, 'flutter'), '3.13.2');
    writeFileSync(join(bin, 'cache', 'dart-sdk', 'bin', `dartvm${EXE}`), '');
    const found = find(bin);
    assert.equal(found.ok, true);
    assert.equal(found.via, 'flutter');
    assert.equal(found.version, '3.13.2');
    assert.equal(found.sdk, join(bin, 'cache', 'dart-sdk'));
    // Newer SDKs have the VM as its own program.
    assert.equal(found.vm, join(bin, 'cache', 'dart-sdk', 'bin', `dartvm${EXE}`));
  });

  it('says how to install it when there is none', () => {
    const found = find(join(dir, 'nothing-here'));
    assert.deepEqual(
      { ok: found.ok, error: found.error, message: found.message },
      { ok: false, error: 'no-dart', message: NEEDS_DART },
    );
    assert.match(NEEDS_DART, /dart\.dev\/get-dart/);
    assert.match(NEEDS_DART, /flutter doctor/);
  });

  it('says so when Flutter has not downloaded its Dart yet', () => {
    const found = find(fakeFlutter(join(dir, 'flutter-new'), null));
    assert.equal(found.error, 'flutter-not-ready');
    assert.equal(found.message, FLUTTER_NOT_READY);
  });

  it('refuses Dart 2, and prefers a Dart 3 later on PATH', () => {
    const old = fakeSdk(join(dir, 'dart-2'), '2.19.6');
    const refused = find(old);
    assert.equal(refused.error, 'old-dart');
    assert.match(refused.message, /has Dart 2\.19\.6/);
    const found = find(old, fakeSdk(join(dir, 'dart-3'), '3.0.0'));
    assert.equal(found.ok, true);
    assert.equal(found.version, '3.0.0');
  });

  it('reports a missing SDK as one red check, without starting anything', async () => {
    const r = await check(
      { root: dir, content: root, workDir: dir, code: '', step: step() },
      { PATH: join(dir, 'nothing-here'), OFFERPATH_DART_NO_GUESS: '1' },
    );
    assert.deepEqual(
      r.checks.map((c) => [c.label, c.ok, c.message]),
      [['The Dart SDK is installed', false, NEEDS_DART]],
    );
  });
});

describe('reading Dart’s messages', () => {
  it('keeps the errors, their lines and the advice', () => {
    const errors = parseCompile(
      [
        "checks.dart:4:3: Error: Method not found: 'missing'.",
        '  missing(3);',
        '  ^^^^^^^',
        "main.dart:4:15: Error: The getter 'lenght' isn't defined for the type 'String'.",
        "Try correcting the name to the name of an existing getter, or defining a getter or field named 'lenght'.",
        '  return name.lenght;',
        '              ^^^^^^',
        "C:\\work\\run-1\\main.dart:9:34: Error: The type 'Shape' is not exhaustively matched by the switch cases since it doesn't match 'Square()'.",
        " - 'Shape' is from 'main.dart'.",
        "Try adding a wildcard pattern or cases that match 'Square()'.",
        'main.dart:2:7: Warning: something harmless',
      ].join('\r\n'),
    );
    assert.deepEqual(
      errors.map((e) => [e.file, e.line, e.column]),
      [
        ['checks.dart', 4, 3],
        ['main.dart', 4, 15],
        ['main.dart', 9, 34],
      ],
    );
    assert.match(errors[1].advice, /^Try correcting the name/);
    assert.match(errors[2].advice, /^Try adding a wildcard pattern/);
  });

  it('reads the analyzer’s machine format, the learner’s file only', () => {
    const notes = parseAnalyze(
      [
        "WARNING|STATIC_WARNING|INVALID_NULL_AWARE_OPERATOR|C:\\\\work\\\\run-1\\\\main.dart|2|17|2|The receiver can't be null, so the null-aware operator '?.' is unnecessary.",
        "WARNING|STATIC_WARNING|UNUSED_LOCAL_VARIABLE|/work/run-1/main.dart|3|7|6|The value of 'a\\|b' isn't used.",
        'WARNING|STATIC_WARNING|UNUSED_IMPORT|/work/run-1/checks.dart|1|8|6|Unused import.',
        'INFO|LINT|PREFER_CONST|/work/run-1/main.dart|5|1|3|A lint.',
        'Analyzing main.dart...',
      ].join('\n'),
    );
    assert.deepEqual(
      notes.map((n) => [n.severity, n.code, n.line]),
      [
        ['WARNING', 'invalid_null_aware_operator', 2],
        ['WARNING', 'unused_local_variable', 3],
      ],
    );
    assert.equal(notes[1].message, "The value of 'a|b' isn't used.");
  });
});

describe(
  'dart checks through the Node helper',
  { skip: !dart.ok && `needs a Dart SDK (${dart.error})`, timeout: 300_000 },
  () => {
    let helper;
    const run = (code, s = step()) =>
      helper.run({
        root,
        content: root,
        harness: 'harness/index.mjs',
        timeoutMs: 30_000,
        memoryMb: 128,
        step: s,
        code,
      });

    before(async () => {
      assert.ok(
        existsSync(join(root, 'node_modules')),
        'Build the pack first: node scripts/playgrounds/build-packs.mjs dart --install',
      );
      helper = await startHelper({ node: pinnedNode(), roots: [root] });
    });
    after(() => helper?.stop());

    it('passes a right answer: plain, virtual time, async, no network', async () => {
      const r = await run(RIGHT);
      assert.equal(r.passed, true, JSON.stringify(r.checks));
      assert.deepEqual(
        r.checks.map((c) => c.label),
        [
          'add(2, 3) is 5',
          'totals of [1, 2, 3]',
          'later waits 300 ms (virtual time)',
          'slow() gives 42 and prints once',
          'the network is off',
        ],
      );
      assert.deepEqual(r.output.find((o) => o.type === 'logs')?.lines, ['working']);
    });

    it('shows expected and got, quickly once warm', async () => {
      const t = Date.now();
      const r = await run(
        HEAD +
          'int add(int a, int b) => a - b;\n' +
          "Map<String, int> totals(List<int> xs) => {'sum': 0};\n" +
          'void later(int ms, void Function() f) { f(); }\n' +
          "Future<int> slow() async { throw StateError('nope'); }\n",
      );
      const ms = Date.now() - t;
      assert.equal(r.passed, false);
      const [add, totals, later, slow, network] = r.checks;
      assert.equal(add.expected, '5');
      assert.equal(add.got, '-1');
      assert.equal(add.message, 'add(2, 3): expected 5, got -1.');
      assert.equal(totals.got, "{'sum': 0}");
      assert.equal(later.message, 'after 299 ms: expected [], got [1].');
      assert.equal(slow.message, 'Your code threw StateError: Bad state: nope (your code, line 5)');
      assert.equal(network.ok, true);
      assert.ok(ms < 8000, `a warm check took ${ms} ms`);
    });

    it('points compile errors at the learner’s lines', async () => {
      const r = await run(
        RIGHT + "String shout(String? s) {\n  int n = 'oops';\n  return s.toUpperCase();\n}\n",
      );
      assert.equal(r.passed, false);
      assert.deepEqual(
        r.checks.map((c) => c.label),
        ['Your code compiles', 'Your code compiles'],
      );
      assert.match(
        r.checks[0].message,
        /A value of type 'String' can't be assigned to a variable of type 'int'\. \(your code, line 7\)/,
      );
      assert.match(r.checks[1].message, /potentially null.*\(your code, line 8\)/);
    });

    it('says so when the code no longer fits the checks', async () => {
      const r = await run(HEAD + ADD + LATER + SLOW);
      assert.equal(r.passed, false);
      assert.equal(r.checks.length, 1);
      assert.equal(r.checks[0].label, 'Your code fits the checks');
      assert.match(r.checks[0].message, /totals/);
      assert.match(r.checks[0].message, /Keep the names, parameters and return types/);
      const told = await run(
        HEAD + ADD + LATER + SLOW,
        step({ 'runner.json': '{"needs":"The checks call totals(list)."}' }),
      );
      assert.match(
        told.checks[0].message,
        /^The checks call totals\(list\)\. The checks could not/,
      );
    });

    it('stops an endless loop, keeps the lines before it, then works again', async () => {
      const r = await run(
        HEAD + ADD + 'Map<String, int> totals(List<int> xs) { while (true) {} }\n' + LATER + SLOW,
      );
      assert.equal(r.passed, false);
      assert.equal(r.stopped, true);
      assert.equal(r.checks[0].ok, true);
      assert.match(r.checks[1].message, /^Stopped after 1\.5 seconds\. Is there an endless loop/);
      assert.match(r.checks[2].message, /^Not run/);
      const again = await run(RIGHT);
      assert.equal(again.passed, true, JSON.stringify(again.checks));
    });

    it('fails only the check whose Future never completes', async () => {
      const r = await run(
        HEAD + ADD + TOTALS + LATER + 'Future<int> slow() => Completer<int>().future;\n',
      );
      assert.equal(r.passed, false);
      assert.notEqual(r.stopped, true);
      assert.deepEqual(
        r.checks.map((c) => c.ok),
        [true, true, true, false, true],
      );
      assert.match(
        r.checks[3].message,
        /did not finish in 1\.5 seconds\. Is there a Future that never completes/,
      );
    });

    it('caps the memory of a run', async () => {
      const r = await run(
        HEAD +
          'int add(int a, int b) { final all = <List<int>>[]; while (true) { all.add(List.filled(100000, 1)); } }\n' +
          TOTALS +
          LATER +
          SLOW,
      );
      assert.equal(r.passed, false);
      assert.match(r.checks[0].message, /used more than 256 MB of memory/);
    });

    it('shows the analyzer’s warnings as notes that do not fail the step', async () => {
      const r = await run(RIGHT + 'int twice(int n) {\n  var unused = 1;\n  return n * 2;\n}\n', {
        ...step(),
        extra: { 'checks.dart': CHECKS },
      });
      assert.equal(r.passed, true, JSON.stringify(r.checks));
      const note = r.output.find((o) => o.type === 'text' && o.tone === 'info');
      // The analyzer is waited for 1.5 s; on a busy computer its notes may be left out.
      if (note)
        assert.match(
          note.text,
          /^Analyzer, line 7: The value of the local variable 'unused' isn't used\./,
        );
    });

    it('lets a stream’s close that left for the real event loop arrive (fakeAsyncSettled)', async () => {
      // Stream.periodic with take: its done event waits for a Future made outside the virtual clock.
      const checks = `import 'dart:async';
import 'lab.dart';
import 'main.dart';

void checks() {
  check('two ticks, then closed', () async {
    var closed = false;
    final seen = <int>[];
    await fakeAsyncSettled((time) {
      ticks(2).listen(seen.add, onDone: () => closed = true);
      time.elapse(const Duration(seconds: 2));
    });
    expect(seen, [0, 1], 'ticks');
    expect(closed, true, 'closed');
  });
  check('a third tick that never comes keeps it open', () async {
    var closed = false;
    await fakeAsyncSettled((time) {
      ticks(3).listen((_) {}, onDone: () => closed = true);
      time.elapse(const Duration(seconds: 2));
    });
    expect(closed, false, 'closed after 2 of 3 seconds');
  });
}
`;
      const r = await run(
        'Stream<int> ticks(int n) => Stream<int>.periodic(const Duration(seconds: 1), (i) => i).take(n);\n',
        step({ 'checks.dart': checks }),
      );
      assert.equal(r.passed, true, JSON.stringify(r.checks));
    });
  },
);
