import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

export function heavy(n) {
  if (n < 0) throw new RangeError('n must not be negative');
  let s = 0;
  for (let i = 0; i < n; i++) s = (s + i * i) % 1000003;
  return s;
}

if (!isMainThread) {
  parentPort.postMessage(heavy(workerData));
}

export function runLimited(n, ms) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: n });
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    const timer = setTimeout(() => {
      worker.terminate();
      finish(reject, new Error(`Worker timed out after ${ms} ms`));
    }, ms);
    worker.once('message', (value) => finish(resolve, value));
    worker.once('error', (err) => finish(reject, err));
    worker.once('exit', (code) => {
      if (code !== 0) finish(reject, new Error(`Worker stopped with exit code ${code}`));
    });
  });
}
