// Tests for the .NET plugin's runner lifecycle, through the real Node helper
// with the real pack (the published C# runner), as the desktop runs a check:
//
//   node scripts/playgrounds/build-packs.mjs dotnet --install
//   node --test plugins/dotnet/deps/harness.test.mjs
//
// (In deps/, so the app doesn't ship it with the plugin's files.) Needs the
// .NET 8 SDK; without it the suite is skipped, like `plugins:verify` does.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

import { check } from '../harness/index.mjs';
import { createSupervisor, NEEDS_SDK } from '../harness/services.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');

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

const sdk = spawnSync('dotnet', ['--list-sdks'], { encoding: 'utf8' });
const hasSdk = sdk.status === 0 && /^8\./m.test(sdk.stdout ?? '');

const ADD_CHECKS = `using Lab;
namespace LabChecks;
public class Checks
{
    [Check("Add(2, 3) is 5")]
    public void A() => Expect.Equal(5, Calc.Add(2, 3), "Add(2, 3)");
    [Check("Add(-1, 1) is 0")]
    public void B() => Expect.Equal(0, Calc.Add(-1, 1), "Add(-1, 1)");
}
`;
const RIGHT = 'public static class Calc { public static int Add(int a, int b) => a + b; }\n';
const step = (checks = ADD_CHECKS, extra = {}) => ({
  id: 't',
  key: 'test/t',
  title: 'T',
  check: { type: 'lib' },
  extra: { 'checks.cs': checks, ...extra },
});

describe(
  'dotnet runner through the Node helper',
  { skip: !hasSdk && 'needs the .NET 8 SDK', timeout: 300_000 },
  () => {
    let helper;
    const run = (code, s = step()) =>
      helper.run({
        root,
        content: root,
        harness: 'harness/index.mjs',
        services: 'harness/services.mjs',
        timeoutMs: 60_000,
        memoryMb: 128,
        setupTimeoutMs: 150_000,
        step: s,
        code,
      });

    before(async () => {
      assert.ok(
        existsSync(join(root, 'pack-data', 'runner', 'LabRunner.dll')),
        'Build the pack first: node scripts/playgrounds/build-packs.mjs dotnet --install',
      );
      helper = await startHelper({ node: pinnedNode(), roots: [root] });
    });
    after(() => helper?.stop());

    it('starts the runner and passes a right answer', { timeout: 180_000 }, async () => {
      const r = await run(RIGHT);
      assert.equal(r.passed, true, JSON.stringify(r.checks));
      assert.deepEqual(
        r.checks.map((c) => c.label),
        ['Add(2, 3) is 5', 'Add(-1, 1) is 0'],
      );
    });

    it(
      'shows expected and got for a wrong answer, quickly once warm',
      { timeout: 60_000 },
      async () => {
        const t = Date.now();
        const r = await run(
          'public static class Calc { public static int Add(int a, int b) => a - b; }\n',
        );
        assert.equal(r.passed, false);
        const red = r.checks.find((c) => !c.ok);
        assert.equal(red.expected, '5');
        assert.equal(red.got, '-1');
        assert.match(red.message, /Add\(2, 3\): expected 5, got -1/);
        assert.ok(Date.now() - t < 15_000, `a warm check took ${Date.now() - t} ms`);
      },
    );

    it('points a compile error at its line', { timeout: 60_000 }, async () => {
      const r = await run(
        'public static class Calc\n{\n    public static int Add(int a, int b) => a + c;\n}\n',
      );
      assert.equal(r.passed, false);
      assert.equal(r.checks[0].label, 'Your code compiles');
      assert.match(r.checks[0].message, /CS0103: .*'c'.*\(your code, line 3\)/);
    });

    it('says so when the code no longer fits the checks', { timeout: 60_000 }, async () => {
      const r = await run(
        'public static class Calculator { public static int Add(int a, int b) => a + b; }\n',
      );
      assert.equal(r.passed, false);
      assert.equal(r.checks[0].label, 'Your code fits the checks');
      assert.match(r.checks[0].message, /Keep the class, method and property names/);
    });

    it(
      'stops an endless loop with a friendly line, then works again',
      { timeout: 120_000 },
      async () => {
        const r = await run(
          'public static class Calc { public static int Add(int a, int b) { while (true) { } } }\n',
        );
        assert.equal(r.passed, false);
        assert.equal(r.stopped, true);
        const red = r.checks.find((c) => !c.ok);
        assert.match(red.message, /Stopped after 5 seconds\. Is there an endless loop/);
        // The stuck runner exits and a fresh one takes over.
        const again = await run(RIGHT);
        assert.equal(again.passed, true, JSON.stringify(again.checks));
      },
    );

    it('runs learner-written xUnit tests against mutants', { timeout: 60_000 }, async () => {
      const given = 'public static class Calc { public static int Add(int a, int b) => a + b; }\n';
      const mutants = JSON.stringify([
        { id: 'minus', find: 'a + b', replace: 'a - b', message: 'Add subtracts' },
      ]);
      const tests =
        'using Xunit;\npublic class CalcTests\n{\n    [Theory]\n    [InlineData(2, 3, 5)]\n    public void Adds(int a, int b, int sum) => Assert.Equal(sum, Calc.Add(a, b));\n}\n';
      const r = await run(tests, {
        ...step(),
        extra: { 'given.cs': given, 'mutants.json': mutants },
      });
      assert.equal(r.passed, true, JSON.stringify(r.checks));
      assert.ok(r.checks.some((c) => c.id === 'mutant-minus' && c.ok));
      const weak = await run(
        'using Xunit;\npublic class CalcTests\n{\n    [Fact]\n    public void Zero() => Assert.Equal(0, Calc.Add(0, 0));\n}\n',
        { ...step(), extra: { 'given.cs': given, 'mutants.json': mutants } },
      );
      assert.equal(weak.passed, false);
      assert.match(
        weak.checks.find((c) => c.id === 'mutant-minus').message,
        /Every test still passes/,
      );
    });
  },
);

describe(
  'dotnet runner lifecycle (in process)',
  { skip: !hasSdk && 'needs the .NET 8 SDK', timeout: 300_000 },
  () => {
    let sup;
    const services = () => ({ port: sup.port, token: sup.token });
    const status = async () =>
      (
        await fetch(`http://127.0.0.1:${sup.port}/status`, {
          method: 'POST',
          headers: { 'x-offerpath-token': sup.token },
          body: '{}',
        })
      ).json();

    before(async () => {
      sup = await createSupervisor({ root });
    });
    after(() => sup?.close());

    it(
      'listens on 127.0.0.1 with a random port and refuses calls without the token',
      { timeout: 30_000 },
      async () => {
        assert.ok(sup.port > 0);
        const res = await fetch(`http://127.0.0.1:${sup.port}/status`, {
          method: 'POST',
          body: '{}',
        });
        assert.equal(res.status, 403);
      },
    );

    it('starts again after the runner is killed', { timeout: 180_000 }, async () => {
      const first = await check({ services: services(), step: step(), code: RIGHT });
      assert.equal(
        first.checks.every((c) => c.ok),
        true,
        JSON.stringify(first.checks),
      );
      const { pid } = await status();
      assert.ok(pid, 'the runner has a pid');
      process.kill(pid);
      const r = await check({ services: services(), step: step(), code: RIGHT });
      assert.equal(
        r.checks.every((c) => c.ok),
        true,
        JSON.stringify(r.checks),
      );
      const after = await status();
      assert.notEqual(after.pid, pid);
    });

    it(
      'explains a stack overflow, which ends the runner, and recovers',
      { timeout: 120_000 },
      async () => {
        const r = await check({
          services: services(),
          step: step(),
          code: 'public static class Calc { public static int Add(int a, int b) => Add(a, b); }\n',
        });
        assert.equal(r.checks.length, 1);
        assert.match(r.checks[0].message, /stack overflow/);
        const again = await check({ services: services(), step: step(), code: RIGHT });
        assert.equal(
          again.checks.every((c) => c.ok),
          true,
          JSON.stringify(again.checks),
        );
      },
    );

    it('kills a runner that stops answering at the hard limit', { timeout: 120_000 }, async () => {
      // A check with a 60 s per-check limit and an endless loop: only the supervisor's hard limit stops it.
      const t = Date.now();
      const res = await fetch(`http://127.0.0.1:${sup.port}/run`, {
        method: 'POST',
        headers: { 'x-offerpath-token': sup.token },
        body: JSON.stringify({
          limitMs: 3000,
          job: {
            action: 'check',
            kind: 'code',
            files: {
              'Program.cs':
                'public static class Calc { public static int Add(int a, int b) { while (true) { } } }',
            },
            checks: { 'Checks.cs': ADD_CHECKS },
            timeoutMs: 60_000,
          },
        }),
      });
      const answer = await res.json();
      assert.match(answer.stopped, /Stopped after 3 seconds/);
      assert.ok(Date.now() - t < 20_000);
      const r = await check({ services: services(), step: step(), code: RIGHT });
      assert.equal(
        r.checks.every((c) => c.ok),
        true,
        JSON.stringify(r.checks),
      );
    });
  },
);

describe('dotnet runner without .NET', { timeout: 60_000 }, () => {
  it('is one clear red line', { timeout: 30_000 }, async () => {
    const sup = await createSupervisor({
      root,
      env: { ...process.env, OFFERPATH_DOTNET: join(root, 'no-such-dotnet') },
    });
    try {
      const r = await check({
        services: { port: sup.port, token: sup.token },
        step: step(),
        code: RIGHT,
      });
      assert.equal(r.checks.length, 1);
      assert.equal(r.checks[0].ok, false);
      assert.equal(r.checks[0].message, NEEDS_SDK);
      assert.equal(
        NEEDS_SDK,
        'This plugin needs the .NET 8 SDK. Install it from https://dotnet.microsoft.com/download/dotnet/8.0, then press Check again.',
      );
    } finally {
      await sup.close();
    }
  });
});
