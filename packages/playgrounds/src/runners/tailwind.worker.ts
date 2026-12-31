/// <reference lib="webworker" />
import type { PageSource } from '../dom/files';
import type { TailwindCompiler } from '../tailwind/compile';

/**
 * Tailwind's compiler, off the page's thread: a style sheet that never ends
 * (`@source inline("{1..99999999}")`) is stopped with its worker, not the app.
 */
let compiler: Promise<TailwindCompiler> | null = null;
const load = () => (compiler ??= import('../tailwind/load').then((m) => m.compileTailwind));

const post = (message: unknown) =>
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(message);

self.onmessage = async (event: MessageEvent<{ id: number; op: string; source?: PageSource }>) => {
  const { id, op, source } = event.data;
  try {
    const compile = await load();
    post({ id, ok: true, result: op === 'compile' && source ? await compile(source) : null });
  } catch (e) {
    post({ id, ok: false, error: e instanceof Error ? e.message : String(e) });
  }
};
