import { describe, expect, it, vi } from 'vitest';

import { createJsRunner } from '../runners/js';
import { latestOnly } from '../runners/types';
import { TimeoutError, WorkerRpc } from '../runners/worker-rpc';
import { loadPlugin } from '../loader';

import { tinyPlugin } from './fixtures';

/** A fake worker: answers `init` at once and each `check` after `delay` ms (never, if null). */
class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  terminated = false;
  constructor(private readonly delay: number | null) {
    FakeWorker.all.push(this);
  }
  postMessage(msg: { id: number; op: string }) {
    const reply = () =>
      this.onmessage?.({
        data: {
          id: msg.id,
          ok: true,
          result: msg.op === 'init' ? null : { passed: true, checks: [], output: [], ms: 1 },
        },
      } as MessageEvent);
    if (msg.op === 'init') queueMicrotask(reply);
    else if (this.delay !== null) setTimeout(reply, this.delay);
  }
  terminate() {
    this.terminated = true;
  }
}

describe('WorkerRpc', () => {
  it('kills a worker that runs past its deadline and starts a new one next time', async () => {
    vi.useFakeTimers();
    const slow = () => new FakeWorker(null) as unknown as Worker;
    const rpc = new WorkerRpc({ create: slow });
    const call = rpc.call({ op: 'check' }, 1000);
    const caught = call.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1001);
    expect(await caught).toBeInstanceOf(TimeoutError);
    expect((FakeWorker.all.at(-1) as FakeWorker).terminated).toBe(true);
    expect(rpc.alive).toBe(false);
    void rpc.call({ op: 'check' }, 1000).catch(() => undefined);
    expect(rpc.started).toBe(2);
    rpc.kill();
    vi.useRealTimers();
  });
});

describe('latestOnly', () => {
  it('drops calls replaced while one runs', async () => {
    const seen: number[] = [];
    const run = latestOnly(async (n: number) => {
      seen.push(n);
      await new Promise((r) => setTimeout(r, 5));
      return n;
    });
    const results = await Promise.all([run(1), run(2), run(3)]);
    expect(results).toEqual([1, null, 3]);
    expect(seen).toEqual([1, 3]);
  });
});

describe('createJsRunner', () => {
  it('turns a stuck worker into a stopped run', async () => {
    vi.useFakeTimers();
    const plugin = loadPlugin(
      tinyPlugin({
        'plugin.json': JSON.stringify({
          id: 'tiny',
          version: '1.0.0',
          format: 1,
          title: 'Tiny',
          summary: 'x',
          topics: ['js'],
          runtime: { kind: 'wasm-js', lib: 'lib.js', timeoutMs: 1000 },
          offline: true,
        }),
      }),
    );
    const runner = createJsRunner(plugin, {
      createWorker: () => new FakeWorker(null) as unknown as Worker,
    });
    const step = plugin.lessons[0]!.steps[1]!;
    const pending = runner.check(step, 'x');
    await vi.advanceTimersByTimeAsync(6000);
    expect(await pending).toMatchObject({ passed: false, stopped: true });
    runner.dispose();
    vi.useRealTimers();
  });
});
