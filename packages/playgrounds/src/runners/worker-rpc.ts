/**
 * One worker, one request at a time, with a deadline. A request that runs
 * past its deadline gets the worker killed (the only way to stop PGlite or
 * a stuck QuickJS), and the next request starts a new one.
 */
export class TimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TimeoutError';
  }
}

export class WorkerStoppedError extends Error {
  constructor(message = 'The code runner stopped.') {
    super(message);
    this.name = 'WorkerStoppedError';
  }
}

type Reply = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string };

export interface WorkerRpcOptions {
  create: () => Worker;
  /** Sent first to every new worker; resolves when it replies (e.g. a database is ready). */
  init?: (rpc: WorkerRpc) => Promise<void>;
  /** Messages that are not replies (progress, a seeded database). */
  onEvent?: (event: unknown) => void;
}

export class WorkerRpc {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private nextId = 1;
  private pending = new Map<
    number,
    {
      resolve: (v: unknown) => void;
      reject: (e: Error) => void;
      timer?: ReturnType<typeof setTimeout>;
    }
  >();
  /** How many times a worker was started; tests read it. */
  started = 0;

  constructor(private readonly options: WorkerRpcOptions) {}

  get alive(): boolean {
    return this.worker !== null;
  }

  private start(): Worker {
    const worker = this.options.create();
    this.started++;
    worker.onmessage = (event: MessageEvent) => {
      const data = event.data as Reply | { type: string };
      if (data && typeof data === 'object' && 'id' in data && typeof data.id === 'number') {
        const p = this.pending.get(data.id);
        if (!p) return;
        this.pending.delete(data.id);
        if (p.timer) clearTimeout(p.timer);
        if (data.ok) p.resolve(data.result);
        else p.reject(new Error(data.error));
        return;
      }
      this.options.onEvent?.(data);
    };
    worker.onerror = (event) => {
      event.preventDefault?.();
      this.kill(new WorkerStoppedError(event.message || 'The code runner did not start.'));
    };
    this.worker = worker;
    return worker;
  }

  /** Starts the worker (and its init) if needed. */
  ensure(): Promise<void> {
    if (this.worker && this.ready) return this.ready;
    this.start();
    const ready = this.options.init ? this.options.init(this) : Promise.resolve();
    this.ready = ready;
    ready.catch(() => {
      if (this.ready === ready) this.kill(new WorkerStoppedError('The code runner did not start.'));
    });
    return ready;
  }

  /** Sends a message to the current worker without waiting for `init` (init uses it). */
  sendRaw<T>(message: Record<string, unknown>, timeoutMs?: number, transfer: Transferable[] = []) {
    const worker = this.worker ?? this.start();
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const entry: {
        resolve: (v: unknown) => void;
        reject: (e: Error) => void;
        timer?: ReturnType<typeof setTimeout>;
      } = { resolve: resolve as (v: unknown) => void, reject };
      if (timeoutMs) {
        entry.timer = setTimeout(() => {
          this.pending.delete(id);
          reject(new TimeoutError(`Stopped after ${Math.round(timeoutMs / 1000)} s.`));
          this.kill(new WorkerStoppedError('A run took too long, so the runner was restarted.'));
        }, timeoutMs);
      }
      this.pending.set(id, entry);
      worker.postMessage({ ...message, id }, transfer);
    });
  }

  /** Sends a message that is not a request (an answer to one of the worker's own events). */
  post(message: Record<string, unknown>) {
    this.worker?.postMessage(message);
  }

  async call<T>(message: Record<string, unknown>, timeoutMs: number): Promise<T> {
    await this.ensure();
    return this.sendRaw<T>(message, timeoutMs);
  }

  /** Stops the worker; whatever was waiting fails. */
  kill(reason: Error = new WorkerStoppedError()) {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    const pending = [...this.pending.values()];
    this.pending.clear();
    for (const p of pending) {
      if (p.timer) clearTimeout(p.timer);
      p.reject(reason);
    }
  }
}
