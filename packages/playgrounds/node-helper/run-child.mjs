// One check run, in its own process (started by helper.mjs). It loads the
// plugin's harness, says "ready" (the run's time limit starts then, so
// loading Express or an ORM is not counted), runs the check and sends the
// result. The helper kills it when the time is up.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const send = (msg) => new Promise((resolve) => process.send(msg, () => resolve()));
const message = (e) => String(e?.stack || e?.message || e).slice(0, 4000);

process.once('message', async (job) => {
  let harness;
  try {
    harness = await import(pathToFileURL(join(job.content, job.harness)).href);
    if (typeof harness.check !== 'function')
      throw new Error(`${job.harness} has no "check" function.`);
    await harness.prepare?.(job);
  } catch (e) {
    await send({
      type: 'result',
      result: {
        checks: [{ id: 'load', label: 'The plugin loads', ok: false, message: message(e) }],
        output: [],
      },
    });
    process.exit(0);
  }
  await send({ type: 'ready' });
  try {
    const result = await harness.check(job);
    await send({ type: 'result', result });
  } catch (e) {
    await send({
      type: 'result',
      result: {
        checks: [{ id: 'crash', label: 'Your code runs', ok: false, message: message(e) }],
        output: [],
      },
    });
  }
  process.exit(0);
});
