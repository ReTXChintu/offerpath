// The types of the lab's `vitest` (vitest-lite.mjs): Vitest's own for expect and vi.fn.
import type { ExpectStatic } from '@vitest/expect';
import type { fn, spyOn } from '@vitest/spy';

export declare const expect: ExpectStatic;
export declare function describe(name: string, body: () => void): void;
export declare function it(name: string, body?: () => unknown): void;
export declare const test: typeof it;
export declare function beforeEach(body: () => unknown): void;
export declare function afterEach(body: () => unknown): void;
export interface Vi {
  fn: typeof fn;
  spyOn: typeof spyOn;
  clearAllMocks(): Vi;
  restoreAllMocks(): Vi;
  useFakeTimers(): Vi;
  useRealTimers(): Vi;
  advanceTimersByTime(ms: number): Vi;
  advanceTimersByTimeAsync(ms: number): Promise<Vi>;
  runAllTimers(): Vi;
  runAllTimersAsync(): Promise<Vi>;
}
export declare const vi: Vi;
export type { Mock, MockInstance } from '@vitest/spy';
