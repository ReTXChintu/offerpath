import { describe, expect, it, vi } from 'vitest';

import { createDomRunner } from '../runners/dom';
import { createTailwindService, TAILWIND_TOO_SLOW } from '../runners/tailwind';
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

describe('createDomRunner', () => {
  const domPlugin = () =>
    loadPlugin(
      tinyPlugin({
        'plugin.json': JSON.stringify({
          id: 'tiny',
          version: '1.0.0',
          format: 1,
          title: 'Tiny',
          summary: 'x',
          topics: ['html'],
          runtime: { kind: 'dom', timeoutMs: 1000 },
          offline: true,
        }),
      }),
    );

  /** A page host that records what it was asked. */
  const fakePage = () => {
    const seen: string[] = [];
    return {
      seen,
      host: {
        open: async (source: { html: string }) => void seen.push(`open ${source.html}`),
        call: async (op: string, args: unknown[]) => {
          seen.push(`${op} ${JSON.stringify(args)}`);
          if (op === 'boom') throw new Error('No such thing.');
          return 3;
        },
        close: async () => void seen.push('close'),
      },
    };
  };

  /**
   * A worker that, on `check`, asks the page three questions the way the
   * QuickJS engine does, then answers with what it was told.
   */
  class AskingWorker {
    onmessage: ((e: MessageEvent) => void) | null = null;
    onerror: ((e: ErrorEvent) => void) | null = null;
    private pending: { id: number; got: unknown[] } | null = null;
    private emit(data: unknown) {
      queueMicrotask(() => this.onmessage?.({ data } as MessageEvent));
    }
    postMessage(msg: {
      id?: number;
      op: string;
      page?: boolean;
      call?: number;
      ok?: boolean;
      value?: unknown;
      error?: string;
    }) {
      if (msg.op === 'init') {
        this.emit({ id: msg.id, ok: true, result: msg.page === true ? null : 'not a page run' });
      } else if (msg.op === 'check') {
        this.pending = { id: msg.id!, got: [] };
        this.emit({ type: 'page', call: 1, method: 'open', op: '', args: [{ html: '<p>x</p>' }] });
        this.emit({ type: 'page', call: 2, method: 'call', op: 'count', args: ['p'] });
        this.emit({ type: 'page', call: 3, method: 'call', op: 'boom', args: [] });
        this.emit({ type: 'page', call: 4, method: 'close', op: '', args: [] });
      } else if (msg.op === 'page-reply' && this.pending) {
        this.pending.got.push(msg.ok ? msg.value : `error: ${msg.error}`);
        if (msg.call === 4) {
          const { id, got } = this.pending;
          this.pending = null;
          this.emit({
            id,
            ok: true,
            result: {
              passed: true,
              checks: [{ id: 'c', label: JSON.stringify(got), ok: true }],
              output: [],
              ms: 1,
            },
          });
        }
      }
    }
    terminate() {}
  }

  it("answers the worker's questions about the page from the page host", async () => {
    const page = fakePage();
    const plugin = domPlugin();
    const runner = createDomRunner(plugin, {
      createWorker: () => new AskingWorker() as unknown as Worker,
      pageHost: page.host,
    });
    const run = await runner.check(plugin.lessons[0]!.steps[1]!, '<p>x</p>');
    expect(page.seen).toEqual(['open <p>x</p>', 'count ["p"]', 'boom []', 'close']);
    // The count came back, the failure came back as an error, not as a crash.
    expect(run?.checks[0]?.label).toBe('[null,3,"error: No such thing.",null]');
    runner.dispose();
  });

  it('turns a stuck worker into a stopped run and takes the page away', async () => {
    vi.useFakeTimers();
    const page = fakePage();
    const plugin = domPlugin();
    const runner = createDomRunner(plugin, {
      createWorker: () => new FakeWorker(null) as unknown as Worker,
      pageHost: page.host,
    });
    const pending = runner.check(plugin.lessons[0]!.steps[1]!, 'x');
    await vi.advanceTimersByTimeAsync(6000);
    expect(await pending).toMatchObject({ passed: false, stopped: true });
    expect(page.seen).toEqual(['close']);
    runner.dispose();
    vi.useRealTimers();
  });
});

describe('createTailwindService', () => {
  /** A compiler worker that answers with the CSS it was given, except for a page that never ends. */
  class CompilingWorker {
    static made: CompilingWorker[] = [];
    onmessage: ((e: MessageEvent) => void) | null = null;
    onerror: ((e: ErrorEvent) => void) | null = null;
    compiled = 0;
    stopped = false;
    constructor() {
      CompilingWorker.made.push(this);
    }
    postMessage(msg: { id: number; op: string; source?: { css: string } }) {
      if (msg.source?.css === 'endless') return;
      if (msg.op === 'compile') this.compiled++;
      const result = msg.source ? { css: `made ${msg.source.css}`, unknown: [] } : null;
      queueMicrotask(() =>
        this.onmessage?.({ data: { id: msg.id, ok: true, result } } as MessageEvent),
      );
    }
    terminate() {
      this.stopped = true;
    }
  }
  const source = (css: string) => ({ html: '', css, files: [] });
  const service = () => {
    CompilingWorker.made = [];
    return createTailwindService(() => new CompilingWorker() as unknown as Worker);
  };

  it('compiles a page once for the preview and the checks, and stops with the last user', async () => {
    const shared = service();
    const preview = shared.use();
    const checks = shared.use();
    expect(CompilingWorker.made).toHaveLength(0);
    expect(await preview.compile(source('a'))).toMatchObject({ css: 'made a' });
    expect(await checks.compile(source('a'))).toMatchObject({ css: 'made a' });
    expect(await checks.compile(source('b'))).toMatchObject({ css: 'made b' });
    const [worker] = CompilingWorker.made;
    expect(CompilingWorker.made).toHaveLength(1);
    expect(worker!.compiled).toBe(2);
    preview.release();
    preview.release();
    expect(worker!.stopped).toBe(false);
    checks.release();
    expect(worker!.stopped).toBe(true);
  });

  it('kills a compile that never ends, says so, and works again', async () => {
    vi.useFakeTimers();
    try {
      const mine = service().use();
      const pending = mine.compile(source('endless'));
      await vi.advanceTimersByTimeAsync(7000);
      expect(await pending).toEqual({ css: '', error: TAILWIND_TOO_SLOW, unknown: [] });
      expect(CompilingWorker.made[0]!.stopped).toBe(true);
      expect(await mine.compile(source('a'))).toMatchObject({ css: 'made a' });
      expect(CompilingWorker.made).toHaveLength(2);
      mine.release();
    } finally {
      vi.useRealTimers();
    }
  });
});
