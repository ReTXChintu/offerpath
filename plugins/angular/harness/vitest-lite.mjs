// What `import { … } from 'vitest'` is in the Angular plugin (deps/build-pack.mjs
// bundles it into the pack as the package "vitest").
//
// `ng test` runs Vitest. Its runner needs worker processes and Vite; a check
// already is its own process, so the lab has a small runner of its own around
// Vitest's real `expect` and `vi.fn` (@vitest/expect, @vitest/spy) and the
// fake timers Vitest uses (@sinonjs/fake-timers). Supported: describe, it,
// test, beforeEach, afterEach, expect, and vi.fn, spyOn, useFakeTimers,
// useRealTimers, advanceTimersByTime(Async), runAllTimers(Async),
// clearAllMocks, restoreAllMocks.
import {
  addCustomEqualityTesters,
  ASYMMETRIC_MATCHERS_OBJECT,
  customMatchers,
  getState,
  GLOBAL_EXPECT,
  JestAsymmetricMatchers,
  JestChaiExpect,
  JestExtend,
  setState,
} from '@vitest/expect';
import { clearAllMocks, fn, restoreAllMocks, spyOn } from '@vitest/spy';
import FakeTimers from '@sinonjs/fake-timers';
import * as chai from 'chai';

chai.use(JestExtend);
chai.use(JestChaiExpect);
chai.use(JestAsymmetricMatchers);

let assertions = 0;
export const expect = (value, message) => {
  assertions += 1;
  return chai.expect(value, message);
};
Object.assign(expect, chai.expect, globalThis[ASYMMETRIC_MATCHERS_OBJECT]);
expect.getState = () => getState(expect);
expect.setState = (state) => setState(state, expect);
expect.extend = (matchers) => chai.expect.extend(expect, matchers);
expect.addEqualityTesters = (testers) => addCustomEqualityTesters(testers);
globalThis[GLOBAL_EXPECT] = expect;
setState({ assertionCalls: 0, isExpectingAssertions: false, currentTestName: '' }, expect);
expect.extend(customMatchers);

let clock = null;
const needClock = () => {
  if (!clock) throw new Error('Call vi.useFakeTimers() before you move the time.');
  return clock;
};
export const vi = {
  fn,
  spyOn: (...args) => spyOn(...args),
  clearAllMocks: () => (clearAllMocks(), vi),
  restoreAllMocks: () => (restoreAllMocks(), vi),
  useFakeTimers: () => {
    clock ??= FakeTimers.install({ now: Date.now(), toFake: FAKED });
    return vi;
  },
  useRealTimers: () => {
    clock?.uninstall();
    clock = null;
    return vi;
  },
  advanceTimersByTime: (ms) => (needClock().tick(ms), vi),
  advanceTimersByTimeAsync: async (ms) => (await needClock().tickAsync(ms), vi),
  runAllTimers: () => (needClock().runAll(), vi),
  runAllTimersAsync: async () => (await needClock().runAllAsync(), vi),
};
const FAKED = ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'Date'];

let root;
let current;
const suite = (name, parent) => ({ name, parent, before: [], after: [], tests: [], suites: [] });
const reset = () => {
  root = current = suite('', null);
};
reset();

export function describe(name, body) {
  const mine = suite(name, current);
  current.suites.push(mine);
  current = mine;
  try {
    body();
  } finally {
    current = mine.parent;
  }
}
export function it(name, body) {
  current.tests.push({ name, body });
}
export const test = it;
export const beforeEach = (fnToRun) => void current.before.push(fnToRun);
export const afterEach = (fnToRun) => void current.after.unshift(fnToRun);

/** For the harness: runs what the file declared; every test alone, in order. */
export const lab = {
  reset,
  async run({ setup, teardown, timeoutMs = 3000 } = {}) {
    const results = [];
    const walk = async (s, path) => {
      const names = s.name ? [...path, s.name] : path;
      const chain = [];
      for (let p = s; p; p = p.parent) chain.unshift(p);
      for (const { name, body } of s.tests) {
        const title = [...names, name].join(' > ');
        assertions = 0;
        let error = null;
        let timer;
        try {
          await setup?.();
          await Promise.race([
            (async () => {
              for (const c of chain) for (const f of c.before) await f();
              await body?.();
            })(),
            new Promise((_, reject) => {
              timer = REAL_SET_TIMEOUT(
                () => reject(new Error(`The test did not finish in ${timeoutMs / 1000} seconds.`)),
                timeoutMs,
              );
            }),
          ]);
        } catch (e) {
          error = e;
        }
        REAL_CLEAR_TIMEOUT(timer);
        for (const c of [...chain].reverse())
          for (const f of c.after)
            try {
              await f();
            } catch (e) {
              error ??= e;
            }
        vi.useRealTimers();
        restoreAllMocks();
        try {
          await teardown?.();
        } catch (e) {
          error ??= e;
        }
        results.push({ title, error, assertions });
      }
      for (const inner of s.suites) await walk(inner, names);
    };
    await walk(root, []);
    return results;
  },
};
const REAL_SET_TIMEOUT = globalThis.setTimeout;
const REAL_CLEAR_TIMEOUT = globalThis.clearTimeout;
