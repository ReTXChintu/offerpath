import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

export function heavy(n) {
  let s = 0;
  for (let i = 0; i < n; i++) s = (s + i * i) % 1000003;
  return s;
}

if (!isMainThread) {
  parentPort.postMessage(heavy(workerData));
}

export function heavyAsync(n) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: n });
    worker.once('message', resolve);
    worker.once('error', reject);
  });
}
