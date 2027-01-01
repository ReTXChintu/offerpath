/// <reference lib="webworker" />
import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from 'quickjs-emscripten-core';

import type { PageSource } from '../dom/files';
import type { OpenedPage, PageHost } from '../dom/ops';
import { JsEngine, type JsPluginCode, type JsStep } from '../js/engine';
import { typeScriptFrom } from '../ts/compiler';

/** The wasm-js runner: QuickJS, the plugin's library and its checks, off the page's thread. */
let engine: JsEngine | null = null;
let quickjs: Promise<QuickJSWASMModule> | null = null;
const loadQuickJS = () => (quickjs ??= newQuickJSWASMModuleFromVariant(variant));
/** The compiler is its own chunk, loaded only by TypeScript plugins (about 3 MB minified). */
const loadTypeScript = async () => typeScriptFrom(await import('typescript'));

type Message =
  | { id: number; op: 'init'; code: JsPluginCode; timeoutMs: number; page?: boolean }
  | { id: number; op: 'check'; step: JsStep; code: string }
  | { op: 'page-reply'; call: number; ok: boolean; value?: unknown; error?: string };

const post = (message: unknown) =>
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(message);

/**
 * The `dom` runner's page lives in the app's page, where the DOM is: the
 * worker asks for it with `{ type: 'page' }` events and the runner answers
 * with `page-reply` (runners/dom.ts).
 */
let nextCall = 1;
const asked = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
const ask = (method: 'open' | 'call' | 'close', op: string, args: unknown[]) =>
  new Promise<unknown>((resolve, reject) => {
    const call = nextCall++;
    asked.set(call, { resolve, reject });
    post({ type: 'page', call, method, op, args });
  });
const pageHost: PageHost = {
  open: (source: PageSource) => ask('open', '', [source]) as Promise<OpenedPage | void>,
  call: (op, args) => ask('call', op, args),
  close: async () => void (await ask('close', '', [])),
};

self.onmessage = async (event: MessageEvent<Message>) => {
  const msg = event.data;
  if (msg.op === 'page-reply') {
    const waiting = asked.get(msg.call);
    asked.delete(msg.call);
    if (msg.ok) waiting?.resolve(msg.value);
    else waiting?.reject(new Error(msg.error ?? 'The page could not be read.'));
    return;
  }
  try {
    if (msg.op === 'init') {
      engine = new JsEngine(
        loadQuickJS,
        msg.code,
        msg.timeoutMs,
        loadTypeScript,
        msg.page ? pageHost : undefined,
      );
      await loadQuickJS();
      // Parse the ES library now, so the first check is not the slow one.
      if (msg.code.typesLib !== undefined) await engine.warmTypeScript();
      post({ id: msg.id, ok: true, result: null });
      return;
    }
    if (!engine) throw new Error('The runner is not ready yet.');
    post({ id: msg.id, ok: true, result: await engine.check(msg.step, msg.code) });
  } catch (e) {
    post({ id: msg.id, ok: false, error: e instanceof Error ? e.message : String(e) });
  }
};
