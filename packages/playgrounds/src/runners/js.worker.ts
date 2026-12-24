/// <reference lib="webworker" />
import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from 'quickjs-emscripten-core';

import { JsEngine, type JsPluginCode, type JsStep } from '../js/engine';
import { typeScriptFrom } from '../ts/compiler';

/** The wasm-js runner: QuickJS, the plugin's library and its checks, off the page's thread. */
let engine: JsEngine | null = null;
let quickjs: Promise<QuickJSWASMModule> | null = null;
const loadQuickJS = () => (quickjs ??= newQuickJSWASMModuleFromVariant(variant));
/** The compiler is its own chunk, loaded only by TypeScript plugins (about 3 MB minified). */
const loadTypeScript = async () => typeScriptFrom(await import('typescript'));

type Message =
  | { id: number; op: 'init'; code: JsPluginCode; timeoutMs: number }
  | { id: number; op: 'check'; step: JsStep; code: string };

const post = (message: unknown) =>
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(message);

self.onmessage = async (event: MessageEvent<Message>) => {
  const msg = event.data;
  try {
    if (msg.op === 'init') {
      engine = new JsEngine(loadQuickJS, msg.code, msg.timeoutMs, loadTypeScript);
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
