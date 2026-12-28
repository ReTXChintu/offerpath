// The Python plugin's worker thread: Pyodide runs here, so the harness's
// main thread stays free to stop it (harness/index.mjs). It starts Python
// (from the pack's snapshot, harness/boot.mjs), loads runner.py, says
// "ready", then runs one check per message, sending each check line and
// printed line back as it happens.
import { readFileSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';

import { startPython } from './boot.mjs';

const post = (msg) => parentPort.postMessage(msg);

const { py, from, ms, note } = await startPython({
  packData: workerData.packData,
  out: (text) => post({ type: 'log', text }),
  err: (text) => post({ type: 'log', text: `[stderr] ${text}` }),
});
// The main thread writes 2 (SIGINT) here when the time is up: Python raises KeyboardInterrupt.
py.setInterruptBuffer(new Int32Array(workerData.interrupt));
const ns = py.globals.get('dict')();
ns.set('__name__', 'offerpath_runner');
py.runPython(readFileSync(new URL('./runner.py', import.meta.url), 'utf8'), { globals: ns });
post({ type: 'ready', from, ms, ...(note ? { note } : {}) });

parentPort.on('message', async (job) => {
  ns.set('_code', job.code);
  ns.set('_files', JSON.stringify(job.files));
  ns.set('_step', JSON.stringify(job.step));
  ns.set('_emit', (kind, text) => post({ type: kind, text }));
  try {
    await py.runPythonAsync('await main(_code, _files, _step, _emit)', { globals: ns });
    post({ type: 'done' });
  } catch (e) {
    post({ type: 'error', text: String(e?.message ?? e) });
  }
});
