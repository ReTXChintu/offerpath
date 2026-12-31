// Tests for the Java plugin's runner, through the real Node helper with the
// real pack (Java 25, Spring Boot), as the desktop runs a check:
//
//   node scripts/playgrounds/build-packs.mjs java --install
//   node --test plugins/java/deps/harness.test.mjs
//
// (In deps/, so the app doesn't ship it with the plugin's files.) The helper
// gets exactly the environment the desktop gives it (`minimal_env` in
// crates/offerpath-playgrounds/src/helper.rs): no TEMP, no home folder, no
// JAVA_HOME. Skipped without the pack.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

import { buildJob, check, prepare, STILL_STARTING } from '../harness/index.mjs';
import { ARCHIVE } from '../harness/runtime.mjs';
import { createSupervisor, Runner } from '../harness/services.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');
const hasPack = existsSync(join(root, 'pack-data', 'lib', 'lab-runner.jar'));

/** What the desktop keeps of its own environment, and nothing else. */
export function minimalEnv() {
  const env = {};
  for (const k of ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'windir', 'COMSPEC', 'PATHEXT', 'LANG'])
    if (process.env[k] !== undefined) env[k] = process.env[k];
  // Node on Windows hands a child these from its own environment unless they are set: empty is "not there".
  if (process.platform === 'win32') for (const k of ['TEMP', 'TMP', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'USERNAME', 'USERDOMAIN']) env[k] = '';
  return env;
}

/** The pinned Node build-packs.mjs downloaded, else this one. */
function pinnedNode() {
  const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
  const platform = `${process.platform}-${process.arch}`;
  const build = pin.builds[platform];
  const bin = build && join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${platform}`, build.binary);
  return bin && existsSync(bin) ? bin : process.execPath;
}

const CHECKS = `import lab.*;
class Checks {
    @Check("twice(2) is 4") void a() { Expect.equal(4, Calc.twice(2), "twice(2)"); }
    @Check("twice(0) is 0") void b() { Expect.equal(0, Calc.twice(0), "twice(0)"); }
}
`;
const RIGHT = 'class Calc {\n    static int twice(int n) {\n        return n * 2;\n    }\n}\n';
const body = (statement) => `class Calc {\n    static int twice(int n) {\n        ${statement}\n    }\n}\n`;
const step = (extra = {}, checks = CHECKS) => ({
  id: 't',
  key: 'test/t',
  title: 'T',
  check: { type: 'lib' },
  extra: { ...(checks ? { 'checks.java': checks } : {}), ...extra },
});

describe('buildJob', () => {
  it('puts a missing package line back without moving a line', () => {
    const checks = 'package app;\nclass Checks {}';
    const s = step({ 'runner.json': '{"spring": ["web"]}', 'application-prod.properties': 'a=b' }, checks);
    assert.equal(buildJob(s, 'import java.util.*;\nclass A {}').main, 'package app; import java.util.*;\nclass A {}');
    assert.equal(buildJob(s, '// mine\npackage app;\nclass A {}').main, '// mine\npackage app;\nclass A {}');
    const job = buildJob(s, 'package app;');
    assert.deepEqual([job.spring, job.checkMs, job.resources], [['web'], 20_000, { 'application-prod.properties': 'a=b' }]);
    assert.equal(buildJob(step(), 'class A {}').main, 'class A {}');
  });

  it('refuses a planted bug that fits nowhere or twice', () => {
    const s = (find) =>
      step({ 'given.java': 'class A { int x = 1; int y = 1; }', 'mutants.json': JSON.stringify([{ id: 'm', find, replace: '2', message: 'm' }]) }, null);
    assert.throws(() => buildJob(s('= 1'), ''), /exactly once/);
    assert.throws(() => buildJob(s('= 7'), ''), /exactly once/);
    assert.equal(buildJob(s('x = 1'), '').mutants[0].sources['given.java'], 'class A { int 2; int y = 1; }');
  });
});

describe('the Java runner through the Node helper', { skip: !hasPack && 'needs the java pack', timeout: 600_000 }, () => {
  let helper;
  const run = (code, s = step()) =>
    helper.run({
      root,
      content: root,
      harness: 'harness/index.mjs',
      services: 'harness/services.mjs',
      timeoutMs: 120_000,
      memoryMb: 128,
      setupTimeoutMs: 150_000,
      step: s,
      code,
    });
  const red = (r) => r.checks.filter((c) => !c.ok);

  before(async () => {
    helper = await startHelper({ node: pinnedNode(), roots: [root], env: minimalEnv() });
  });
  after(async () => {
    await helper?.stop();
    const left = existsSync(join(root, 'runs')) ? readdirSync(join(root, 'runs')).filter((f) => f.startsWith('java-')) : [];
    assert.deepEqual(left, [], 'the work folder is gone after a stop');
  });

  it('runs a right answer', async () => {
    const r = await run(RIGHT);
    assert.deepEqual(r.checks.map((c) => [c.label, c.ok]), [['twice(2) is 4', true], ['twice(0) is 0', true]]);
    assert.equal(r.passed, true);
  });

  it('shows expected and got, and what was printed', async () => {
    const r = await run(body('System.out.println("n = " + n + " ✓"); return n + 1;'));
    assert.equal(r.checks[0].expected, '4');
    assert.equal(r.checks[0].got, '3');
    assert.deepEqual(r.output[0], { type: 'logs', lines: ['n = 2 ✓', 'n = 0 ✓'] });
  });

  it('puts compile errors on the learner’s own line', async () => {
    const r = await run(body('return "four";'));
    assert.equal(r.checks.length, 1);
    assert.match(r.checks[0].message, /String cannot be converted to int \(your code, line 3\)/);
    const syntax = await run('class Calc {\n  static int twice(int n) { return n * 2 }\n}');
    assert.match(syntax.checks[0].message, /';' expected \(your code, line 2\)/);
  });

  it('says so when only the checks don’t compile', async () => {
    const r = await run('class Calc { static int doubled(int n) { return n * 2; } }');
    assert.equal(r.checks[0].label, 'Your code fits the checks');
    assert.match(r.checks[0].message, /method twice\(int\)/);
  });

  it('names an exception with its line', async () => {
    const r = await run(body('String s = null; return s.length();'));
    assert.match(r.checks[0].message, /NullPointerException.*\(your code, line 3\)/);
  });

  it('stops an endless loop and keeps the same Java running', async () => {
    const slow = step({ 'runner.json': '{"checkMs": 1000}' });
    const t = Date.now();
    const r = await run(body('while (n == 2) { try { n = n; } catch (Throwable e) { } } return 0;'), slow);
    assert.equal(r.stopped, true);
    assert.match(r.checks[0].message, /Stopped after \d seconds?\. .*endless loop/);
    assert.equal(r.checks[1].ok, true, 'the next check still runs');
    assert.ok(Date.now() - t < 15_000);
    assert.equal((await run(RIGHT)).passed, true);
  });

  it('stops endless recursion, waiting and a library loop over the learner’s lambda', async () => {
    assert.match((await run(body('return twice(n + 1);'))).checks[0].message, /StackOverflowError.*recursion/s);
    const quick = { 'runner.json': '{"checkMs": 1000}' };
    const wait = await run(body('try { new java.util.concurrent.CountDownLatch(1).await(); } catch (InterruptedException e) { } return 0;'), step(quick));
    assert.match(wait.checks[0].message, /waiting for something that never came/);
    const stream = await run(body('return (int) java.util.stream.IntStream.iterate(1, i -> 1).filter(i -> i > 1).count();'), step(quick));
    assert.equal(stream.stopped, true);
    assert.equal((await run(RIGHT)).passed, true);
  });

  it('doesn’t let System.exit end the runner', async () => {
    const r = await run(body('Runtime.getRuntime().halt(1); System.exit(0); return 4;'));
    assert.match(r.checks[0].message, /System\.exit\(1\).*\(your code, line 3\)/);
    assert.equal((await run(RIGHT)).passed, true);
  });

  it('survives code that uses all the memory', async () => {
    const r = await run(body('var l = new java.util.ArrayList<long[]>(); while (true) l.add(new long[1_000_000]);'));
    assert.match(r.checks[0].message, /OutOfMemoryError: your code used all of the memory/);
    assert.equal((await run(RIGHT)).passed, true, 'a fresh Java runs the next check');
  });

  it('ends the threads a check leaves behind', async () => {
    const r = await run(body('for (int i = 0; i < 20; i++) new Thread(() -> { while (true) { } }).start(); return n * 2;'));
    assert.equal(r.passed, true);
    const t = Date.now();
    assert.equal((await run(RIGHT)).passed, true);
    assert.ok(Date.now() - t < 10_000);
  });

  it('runs the learner’s tests against planted bugs', async () => {
    const s = step(
      {
        'given.java': 'class Calc { static int twice(int n) { return n * 2; } }',
        'mutants.json': JSON.stringify([
          { id: 'plus', find: 'n * 2', replace: 'n + 2', message: 'it adds 2' },
          { id: 'abs', find: 'n * 2', replace: 'Math.abs(n * 2)', message: 'negative numbers turn positive' },
        ]),
      },
      null,
    );
    const test = (...asserts) =>
      `import static org.junit.jupiter.api.Assertions.*;\nimport org.junit.jupiter.api.Test;\nclass T {\n    @Test void t() { ${asserts.join(' ')} }\n}`;
    assert.equal((await run(test('assertEquals(6, Calc.twice(3));', 'assertEquals(-2, Calc.twice(-1));'), s)).passed, true);
    const weak = await run(test('assertEquals(6, Calc.twice(3));'), s);
    assert.deepEqual(weak.checks.map((c) => [c.id, c.ok]), [['tests', true], ['mutant-plus', true], ['mutant-abs', false]]);
    const wrong = await run(test('assertEquals(7, Calc.twice(3));'), s);
    assert.match(red(wrong)[0].message, /expected: <7> but was: <6> \(your code, line 4\)/);
    assert.match(red(await run('class T { }', s))[0].message, /No tests found/);
    const quick = { ...s, extra: { ...s.extra, 'runner.json': '{"checkMs": 1000}' } };
    const stuck = red(await run(test('while (Calc.twice(1) == 2) { }'), quick));
    assert.equal(stuck[0].label, 'Your tests finish');
    assert.match(stuck[0].message, /^Stopped after \d seconds?\. Is there an endless loop\?$/);
  });

  const APP = `package app;
import java.nio.file.*;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.web.bind.annotation.*;
@SpringBootApplication class App {}
@RestController class Hello {
    @GetMapping("/hello/{name}") String hello(@PathVariable String name) { return "hello " + name; }
    @GetMapping("/folders") String folders() { return System.getProperty("java.io.tmpdir") + "|" + System.getProperty("user.home"); }
}
`;
  const webChecks = `package app;
import lab.*;
class Checks {
    @Check("answers") void a() throws Exception {
        var app = Spring.start(App.class);
        Expect.equal("hello asha", app.get("/hello/asha").expect(200).body, "the answer");
        String host = app.context.getEnvironment().getProperty("server.address");
        Expect.equal("127.0.0.1", host, "the address it listens on");
    }
    @Check("folders") void b() throws Exception { System.out.println(Spring.start(App.class).get("/folders").body); }
}
`;
  const web = (extra = {}) => step({ 'runner.json': '{"spring": ["web"]}', ...extra }, webChecks);

  it('starts a real Spring Boot application, with its folders inside the plugin’s own', async () => {
    const r = await run(APP, web());
    assert.deepEqual(red(r), []);
    const folders = r.output[0].lines.find((l) => l.includes('|'));
    // The folder names of this computer are taken out of what is shown.
    assert.match(folders, /tmp\|.*home$/);
    assert.doesNotMatch(folders, /Windows/i);
  });

  it('says why an application doesn’t start, in Spring’s words and without folder names', async () => {
    const r = await run(APP + '@org.springframework.stereotype.Service class S { S(Runnable r) { } }', web());
    assert.match(red(r)[0].message, /does not start\. Parameter 0 of constructor in app\.S required a bean of type 'java\.lang\.Runnable'/);
    const two = await run(
      APP + '@org.springframework.stereotype.Component class A implements Runnable { public void run() { } }\n@org.springframework.stereotype.Component class B implements Runnable { public void run() { } }\n@org.springframework.stereotype.Service class S { S(Runnable r) { } }',
      web(),
    );
    assert.match(red(two)[0].message, /2 were found/);
    assert.doesNotMatch(red(two)[0].message, /runs|[A-Za-z]:\\/);
  });

  it('has only the starters a step names', async () => {
    const jpa = await run('class Calc { static int twice(int n) { return org.springframework.util.StringUtils.hasText("") ? 1 : 2; } }');
    assert.match(jpa.checks[0].message, /package org\.springframework\.util does not exist/);
    const plain = await run(APP, web());
    assert.equal(plain.passed, true, 'no login although Spring Security is on the runner’s class path');
  });
});

describe('the runner’s own life', { skip: !hasPack && 'needs the java pack', timeout: 300_000 }, () => {
  it('uses the shipped class archive', { skip: !existsSync(join(root, 'pack-data', ARCHIVE)) && 'built without one' }, async () => {
    // -Xshare:on makes Java refuse to start when the archive doesn't fit its jars.
    const runner = new Runner({
      packData: join(root, 'pack-data'),
      workDir: join(root, 'runs', 'archive-test'),
      env: minimalEnv(),
      extra: [`-XX:SharedArchiveFile=${join(root, 'pack-data', ARCHIVE)}`, '-Xshare:on'],
    });
    await runner.start();
    await runner.stop();
  });

  it('says what to do when the pack is damaged', async () => {
    const s = await createSupervisor({ root: join(root, 'deps'), env: minimalEnv() });
    try {
      const res = await fetch(`http://127.0.0.1:${s.port}/ready`, { method: 'POST', headers: { 'x-offerpath-token': s.token }, body: '{}' });
      assert.match((await res.json()).message, /install it again/);
      assert.equal((await fetch(`http://127.0.0.1:${s.port}/ready`, { method: 'POST' })).status, 403);
    } finally {
      await s.close();
    }
  });

  it('says that Spring is still starting instead of running into the app’s limit', async () => {
    const s = await createSupervisor({ root, env: minimalEnv() });
    const job = { step: step({ 'runner.json': '{"spring": ["web"]}' }), code: RIGHT, services: { port: s.port, token: s.token } };
    try {
      await prepare(job, 50);
      assert.equal((await check(job, 50)).checks[0].message, STILL_STARTING);
      // It went on in the background, and a check waits for it.
      assert.equal((await check(job, 120_000)).checks.every((c) => c.ok), true);
    } finally {
      await s.close();
    }
  });

  it('starts again after it was killed under a job, and leaves no process', async () => {
    const s = await createSupervisor({ root, env: minimalEnv() });
    const pid = (await s.runner.start()).pid;
    const job = buildJob(step({ 'runner.json': '{"checkMs": 8000}' }), body('try { Thread.sleep(5000); } catch (InterruptedException e) { } return 4;'));
    const answer = s.runner.send(job);
    setTimeout(() => process.kill(pid), 1000);
    assert.match((await answer).crashed, /starts again by itself/);
    const again = await s.runner.send(buildJob(step(), RIGHT));
    assert.equal(again.result.checks.every((c) => c.ok), true);
    const second = s.runner.pid;
    assert.notEqual(second, pid);
    await s.close();
    assert.throws(() => process.kill(second, 0));
  });
});
