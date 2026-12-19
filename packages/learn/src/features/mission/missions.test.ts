import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from 'quickjs-emscripten-core';
import { beforeAll, describe, expect, it } from 'vitest';

import { runMission } from './engine';
import { MISSIONS } from './missions';
import {
  daysBetween,
  emptyProgress,
  learningDay,
  loadProgress,
  recordAttempt,
  swapMission,
  todaysMission,
} from './progress';

let js: QuickJSWASMModule;
beforeAll(async () => {
  js = await newQuickJSWASMModuleFromVariant(variant);
});

describe('missions', () => {
  it('have their own ids', () => {
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length);
  });

  describe.each(MISSIONS)('$id', (mission) => {
    it('starts out red', () => {
      const r = runMission(js, mission, mission.starter);
      expect(r.loadError).toBeUndefined();
      expect(r.tests.some((t) => !t.passed)).toBe(true);
    });
    it('gives bronze, not silver, for the first try', () => {
      const r = runMission(js, mission, mission.firstTry);
      expect(r.tests.filter((t) => !t.passed)).toEqual([]);
      expect(r.silver?.passed).toBe(false);
    }, 30_000);
    it('gives silver for the solution', () => {
      const r = runMission(js, mission, mission.solution);
      expect(r.tests.filter((t) => !t.passed)).toEqual([]);
      expect(r.silver).toMatchObject({ passed: true });
    }, 30_000);
  });
});

describe('the engine', () => {
  const mission = MISSIONS[0]!;
  it('says what a typo is', () => {
    expect(runMission(js, mission, 'function (').loadError).toMatch(/SyntaxError/);
  });
  it('stops an endless loop', () => {
    const r = runMission(js, mission, 'function findRepeats() { while (true) {} }');
    expect(r.tests[0]).toMatchObject({ passed: false, error: expect.stringMatching(/Too slow/) });
  }, 20_000);
  it('shows console.log and what was expected', () => {
    const r = runMission(
      js,
      mission,
      'function findRepeats(a) { console.log("got", a.length); return []; }',
    );
    expect(r.logs[0]).toBe('got 1');
    expect(r.tests[0]!.error).toBe('expected ["e1"], got []');
  });
  it('gives the code no way out', () => {
    const r = runMission(
      js,
      mission,
      'function findRepeats() { return [typeof fetch, typeof process, typeof window, typeof require]; }',
    );
    expect(r.tests[0]!.error).toContain('["undefined","undefined","undefined","undefined"]');
  });
});

describe('progress', () => {
  const run = { bronze: true, silver: true, helped: false, fromScratch: true, seconds: 300 };

  it('keeps one mission all day and never falls behind', () => {
    const first = todaysMission(MISSIONS, emptyProgress(), '2026-12-20');
    expect(todaysMission(MISSIONS, first.progress, '2026-12-20').mission).toBe(first.mission);
    // Ten days away: still one mission, the same unsolved one.
    expect(todaysMission(MISSIONS, first.progress, '2026-12-30').mission).toBe(first.mission);
  });

  it('swaps through all of them', () => {
    let p = todaysMission(MISSIONS, emptyProgress(), '2026-12-20').progress;
    const seen = new Set<string>();
    for (let i = 0; i < MISSIONS.length; i++) {
      seen.add(p.today!.missionId);
      p = swapMission(MISSIONS, p, '2026-12-20');
    }
    expect(seen.size).toBe(MISSIONS.length);
  });

  it('gives gold only days later, without help and from scratch', () => {
    const id = MISSIONS[0]!.id;
    const silver = recordAttempt(emptyProgress(), id, run, '2026-12-20');
    expect(silver.won).toBe('SILVER');
    expect(recordAttempt(silver.progress, id, run, '2026-12-21').won).toBeNull();
    expect(
      recordAttempt(silver.progress, id, { ...run, helped: true }, '2026-12-23').won,
    ).toBeNull();
    expect(
      recordAttempt(silver.progress, id, { ...run, fromScratch: false }, '2026-12-23').won,
    ).toBeNull();
    const gold = recordAttempt(silver.progress, id, { ...run, seconds: 200 }, '2026-12-23');
    expect(gold).toMatchObject({ won: 'GOLD', newBest: true });
    expect(gold.progress.records[id]!.bestSeconds).toBe(200);
  });

  it('starts the day at six, and survives broken storage', () => {
    expect(learningDay(new Date(2026, 11, 20, 5, 59))).toBe('2026-12-19');
    expect(learningDay(new Date(2026, 11, 20, 6, 0))).toBe('2026-12-20');
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(loadProgress({ getItem: () => '{oops' })).toEqual(emptyProgress());
  });
});
