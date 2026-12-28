import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from 'quickjs-emscripten-core';
import { beforeAll, describe, expect, it } from 'vitest';

import { allPassed, stretchPassed, type StepTest } from '../format';
import { JsEngine } from '../js/engine';
import { parseStepTests, runStepTests } from '../js/tests';
import { loadPlugin, PluginLoadError, stepsOf, type PluginFiles } from '../loader';
import { medalDays, pickDaily, swapDaily, todaysDaily } from '../loop/daily';
import { awardMedal, daysBetween, goldIsOpen, mergeMedals, type MedalRecord } from '../loop/medals';
import { buildLearnToday } from '../loop/today';
import type { LearnSummary } from '../loop/progress';

const root = join(__dirname, '..', '..', '..', '..', 'plugins', 'missions');
function readPlugin(dir: string, base = dir, out: PluginFiles = {}): PluginFiles {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) readPlugin(full, base, out);
    else out[relative(base, full).split('\\').join('/')] = readFileSync(full, 'utf8');
  }
  return out;
}
const plugin = loadPlugin(readPlugin(root));
const steps = stepsOf(plugin).map((s) => s.step);

let js: QuickJSWASMModule;
beforeAll(async () => {
  js = await newQuickJSWASMModuleFromVariant(variant);
});

describe('the missions plugin', () => {
  it('has the ten missions, one code step each, with medals and the tests run in the app', () => {
    expect(plugin.manifest).toMatchObject({ id: 'missions', offline: true });
    expect(plugin.manifest.runtime.kind).toBe('wasm-js');
    expect(plugin.lessons).toHaveLength(10);
    for (const step of steps) {
      expect(step).toMatchObject({ kind: 'code', medals: true, check: { type: 'tests' } });
      // The tests are the step's checks, not an extra file; the first try is.
      expect(step.extra['tests.json']).toBeUndefined();
      expect(step.extra['first-try.js']).toBeDefined();
      const tests = parseStepTests(step.checks);
      expect(tests.filter((t) => t.stretch)).toHaveLength(1);
      expect(step.hints).toHaveLength(3);
    }
    expect(plugin.lessons[0]).toMatchObject({ id: 'spendlog-double-payment', group: 'SpendLog' });
  });

  it('runs a mission through the wasm-js engine: bronze for the first try, silver for the solution', async () => {
    const engine = new JsEngine(async () => js, {});
    const step = steps[0]!;
    const asJs = {
      ...step,
      check: step.check!,
    };
    const first = await engine.check(asJs, step.extra['first-try.js']!);
    expect(first.passed).toBe(true);
    expect(stretchPassed(first.checks)).toBe(false);
    expect(first.checks.at(-1)).toMatchObject({ stretch: true, ok: false, message: /Too slow/ });
    const best = await engine.check(asJs, step.solution!);
    expect(stretchPassed(best.checks)).toBe(true);
    const start = await engine.check(asJs, step.starter!);
    expect(start.passed).toBe(false);
  }, 30_000);
});

describe('check: tests', () => {
  const tests: StepTest[] = [
    { name: 'Adds', code: 'equal(add(1, 2), 3);' },
    { name: 'Adds zero', code: 'equal(add(0, 0), 0);' },
    {
      name: 'Fast',
      setup: 'var __n = 2e5;',
      code: 'let s = 0; for (let i = 0; i < __n; i++) s = add(s, 1); equal(s, __n);',
      limitMs: 2000,
      stretch: true,
    },
  ];

  it('says what a typo is, and lists the tests as not run', () => {
    const r = runStepTests(js, tests, 'function (');
    expect(r.checks[0]).toMatchObject({ id: 'load', ok: false, message: /SyntaxError/ });
    expect(r.checks).toHaveLength(4);
    expect(r.passed).toBe(false);
  });

  it('stops an endless loop and skips what comes after', () => {
    const r = runStepTests(js, tests, 'function add() { while (true) {} }');
    expect(r.checks[0]).toMatchObject({ ok: false, message: /Too slow/ });
    expect(r.checks[1]).toMatchObject({ ok: false, message: /earlier test was too slow/ });
    expect(r.checks[2]).toMatchObject({ stretch: true, ok: false });
  }, 20_000);

  it('shows console.log and what was expected; the stretch goal waits for the rest', () => {
    const r = runStepTests(js, tests, 'function add(a) { console.log("got", a); return a; }');
    expect(r.output).toEqual([{ type: 'logs', lines: ['got 1', 'got 0'] }]);
    expect(r.checks[0]!.message).toBe('expected 3, got 1');
    expect(r.checks[2]).toMatchObject({ stretch: true, ok: false, message: /once every other/ });
  });

  it('passes without the stretch goal, and the stretch line carries its time', () => {
    const r = runStepTests(js, tests, 'function add(a, b) { return a + b; }');
    expect(allPassed(r.checks)).toBe(true);
    expect(r.checks[2]).toMatchObject({ stretch: true, ok: true });
    expect(typeof r.checks[2]!.ms).toBe('number');
  });

  it('gives the code no way out', () => {
    const r = runStepTests(
      js,
      [{ name: 'Sealed', code: 'equal(add(), ["undefined","undefined","undefined"]);' }],
      'function add() { return [typeof fetch, typeof process, typeof window]; }',
    );
    expect(r.checks[0]!.ok).toBe(true);
  });

  it('gives a test performance.now(), and shows a returned string on the passed line', () => {
    const r = runStepTests(
      js,
      [
        {
          name: 'Clock',
          code: 'const a = performance.now(); let s = 0; for (let i = 0; i < 1e5; i++) s += i; const b = performance.now(); equal(b >= a, true); return "took " + (b - a >= 0 ? "some" : "no") + " time";',
        },
        { name: 'Plain', code: 'equal(add(1, 2), 3); return 42;' },
      ],
      'function add(a, b) { return a + b; }',
    );
    expect(r.checks[0]).toMatchObject({ ok: true, info: 'took some time' });
    expect(r.checks[1]!.ok).toBe(true);
    expect(r.checks[1]!.info).toBeUndefined();
  });

  describe('checkGrowth', () => {
    const linear =
      'function work(n) { let s = 0; for (let i = 0; i < n; i++) s += i % 7; return s; }';
    const quadratic =
      'function work(n) { let s = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) s += j % 7; return s; }';
    const growth = (sizes: [number, number]): StepTest[] => [
      { name: 'Works', code: "equal(typeof work(3), 'number');" },
      {
        name: 'Grows linearly',
        code: `return checkGrowth({ sizes: [${sizes.join(', ')}], atMost: 8, grew: '4× n', goal: 'linear code takes about 4×', run: (_, n) => work(n), check: (r, n) => equal(typeof r, 'number') });`,
        limitMs: 1_000_000,
        stretch: true,
      },
    ];

    /**
     * A clock that counts work, not time: the engine asks it for the time
     * every so many steps. The verdicts are then exact on any computer,
     * however busy. `slow` is how much longer each step takes at that moment.
     */
    const workClock = (slow: (asked: number) => number = () => 1) => {
      let at = 0;
      let asked = 0;
      return () => (at += slow(asked++));
    };
    const LINEAR: [number, number] = [25_000, 100_000];
    const QUADRATIC: [number, number] = [150, 600];
    const verdict = (code: string, sizes: [number, number], now: () => number) =>
      runStepTests(js, growth(sizes), code, now).checks[1]!;

    it('passes linear work and fails quadratic work, by how the time grows', () => {
      const lin = verdict(linear, LINEAR, workClock());
      expect(lin).toMatchObject({ ok: true, stretch: true });
      expect(lin.info).toMatch(/^4× n took [34](\.\d)?× the time \([\d.]+ ms, then [\d.]+ ms\)\.$/);
      const quad = verdict(quadratic, QUADRATIC, workClock());
      expect(quad).toMatchObject({ ok: false, stretch: true });
      expect(quad.message).toMatch(/^4× n took 1[4-8]× the time .*; linear code takes about 4×\.$/);
    }, 30_000);

    it('gives the same verdicts on a faster or slower computer', () => {
      for (const speed of [1 / 3, 3]) {
        const now = () => workClock(() => speed);
        expect(verdict(linear, LINEAR, now()).ok).toBe(true);
        expect(verdict(quadratic, QUADRATIC, now()).ok).toBe(false);
      }
    }, 30_000);

    it('gives the same verdicts on a busy computer that keeps changing speed', () => {
      // Spells of irregular length, fast and eight times slower in turns.
      const spells = [130, 210, 40, 90, 260, 170, 70, 230, 110, 150, 190, 60];
      for (const from of [0, 1, 2, 3, 4, 5]) {
        const now = () => {
          let spell = from;
          let left = spells[spell]!;
          return workClock(() => {
            if (left-- === 0) left = spells[++spell % spells.length]!;
            return spell % 2 ? 8 : 1;
          });
        };
        expect([from, verdict(linear, LINEAR, now()).ok]).toEqual([from, true]);
        expect([from, verdict(quadratic, QUADRATIC, now()).ok]).toEqual([from, false]);
      }
    }, 30_000);

    it('does not hold a pause of the computer against linear work', () => {
      const paused = (every: number) => workClock((asked) => (asked % every === 60 ? 1500 : 1));
      expect(verdict(linear, LINEAR, paused(1_000_000)).ok).toBe(true);
      expect(verdict(linear, LINEAR, paused(400)).ok).toBe(true);
    }, 30_000);

    it('runs check on the results, and a failing check fails the test', () => {
      const r = runStepTests(
        js,
        [
          { name: 'Works', code: "equal(typeof work(3), 'number');" },
          {
            name: 'Grows',
            code: 'return checkGrowth({ sizes: [100, 400], atMost: 8, make: (n) => Array.from({ length: n }, (_, i) => i), run: (a) => a.length, check: (r, n, a) => equal(r, n + 1) });',
            stretch: true,
          },
        ],
        linear,
      );
      expect(r.checks[1]).toMatchObject({ ok: false, message: 'expected 101, got 100' });
    });
  });

  it('refuses a step without tests.json or with only stretch tests', () => {
    const files = readPlugin(root);
    const key = Object.keys(files).find((k) =>
      k.endsWith('01-spendlog-double-payment/steps/01-mission/tests.json'),
    )!;
    const without = { ...files };
    delete without[key];
    expect(() => loadPlugin(without)).toThrow(/needs a tests.json/);
    const onlyStretch = {
      ...files,
      [key]: JSON.stringify([{ name: 'x', code: 'equal(1, 1);', stretch: true }]),
    };
    expect(() => loadPlugin(onlyStretch)).toThrow(PluginLoadError);
  });
});

describe('medals', () => {
  const run = { stretch: true, helped: false, fromScratch: true, seconds: 300 };

  it('gives bronze for a pass and silver with the stretch goal', () => {
    expect(awardMedal(null, { ...run, stretch: false }, '2026-12-20')).toMatchObject({
      won: 'BRONZE',
      record: { medal: 'BRONZE', bronzeOn: '2026-12-20' },
    });
    expect(awardMedal(null, run, '2026-12-20')).toMatchObject({
      won: 'SILVER',
      record: { medal: 'SILVER', silverOn: '2026-12-20', bestSeconds: 300 },
    });
  });

  it('gives gold only days later, without help and from the starter', () => {
    const silver = awardMedal(null, run, '2026-12-20').record;
    expect(awardMedal(silver, run, '2026-12-21').won).toBeNull();
    expect(awardMedal(silver, { ...run, helped: true }, '2026-12-23').won).toBeNull();
    expect(awardMedal(silver, { ...run, fromScratch: false }, '2026-12-23').won).toBeNull();
    expect(goldIsOpen(silver, '2026-12-23')).toBe(true);
    const gold = awardMedal(silver, { ...run, seconds: 200 }, '2026-12-23');
    expect(gold).toMatchObject({ won: 'GOLD', newBest: true });
    expect(gold.record).toMatchObject({ medal: 'GOLD', goldOn: '2026-12-23', bestSeconds: 200 });
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
  });

  it('merges two records: the better medal, the earliest days, the best time', () => {
    expect(
      mergeMedals(
        { medal: 'BRONZE', bronzeOn: '2026-12-10', bestSeconds: null },
        { medal: 'SILVER', bronzeOn: '2026-12-01', silverOn: '2026-12-02', bestSeconds: 90 },
      ),
    ).toEqual({
      medal: 'SILVER',
      bronzeOn: '2026-12-01',
      silverOn: '2026-12-02',
      goldOn: null,
      bestSeconds: 90,
    });
  });
});

describe('the daily pick', () => {
  const keys = steps.map((s) => s.key);
  const none = new Map<string, MedalRecord>();

  it('keeps one mission all day and never falls behind', () => {
    const first = todaysDaily(keys, none, '2026-12-20');
    expect(first).toBe(keys[0]);
    expect(todaysDaily(keys, none, '2026-12-20', first)).toBe(first);
    // Ten days away: still the same unsolved one.
    expect(pickDaily(keys, none, '2026-12-30')).toBe(first);
    // A step the plugin no longer has is replaced.
    expect(todaysDaily(keys, none, '2026-12-20', 'gone/mission')).toBe(keys[0]);
  });

  it('swaps through all of them', () => {
    let at = todaysDaily(keys, none, '2026-12-20');
    const seen = new Set<string>();
    for (let i = 0; i < keys.length; i++) {
      seen.add(at!);
      at = swapDaily(keys, none, '2026-12-20', at);
    }
    expect(seen.size).toBe(keys.length);
  });

  it('offers something new first, then a gold run every third medal day', () => {
    const records = new Map<string, MedalRecord>([
      [keys[0]!, { medal: 'SILVER', bronzeOn: '2026-12-01', silverOn: '2026-12-01' }],
      [keys[1]!, { medal: 'BRONZE', bronzeOn: '2026-12-02' }],
    ]);
    expect(medalDays(records.values())).toBe(2);
    expect(pickDaily(keys, records, '2026-12-10')).toBe(keys[2]);
    records.set(keys[2]!, { medal: 'BRONZE', bronzeOn: '2026-12-03' });
    expect(pickDaily(keys, records, '2026-12-10')).toBe(keys[0]);
  });

  it('is first in the phone routine, and its plugin is not a path of its own', () => {
    const summary: LearnSummary = {
      goalMinutes: 20,
      today: { date: '2026-12-20', minutes: 0, steps: 0, goalMet: false },
      streak: { current: 0, freeDaysLeft: 1, metToday: false },
      days: [],
      progress: [],
      installed: null,
      review: [],
      mission: keys[3],
    };
    const outline = {
      manifest: { ...plugin.manifest },
      lessons: plugin.lessons.map((l) => ({ ...l, steps: l.steps.map((s) => ({ ...s })) })),
    };
    const day = buildLearnToday({ summary, catalogue: [outline], defaults: ['missions'] });
    expect(day.routine.items[0]).toMatchObject({
      kind: 'mission',
      title: plugin.lessons[3]!.title,
      target: { pluginId: 'missions', lessonId: plugin.lessons[3]!.id, stepId: 'mission' },
    });
    expect(day.routine.items.filter((i) => i.kind === 'next')).toEqual([]);
  });
});
