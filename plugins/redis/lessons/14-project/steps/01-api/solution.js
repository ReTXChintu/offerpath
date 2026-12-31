const LIMIT = 5;
const WINDOW_SECONDS = 10;

async function readJson(req) {
  let text = '';
  for await (const chunk of req) text += chunk;
  return JSON.parse(text);
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

export function createApi({ redis, queue }) {
  /** Counts a request; gives the seconds to wait, or 0 when it is within the limit. */
  async function secondsToWait(customerId) {
    const now = Date.now() / 1000;
    const window = Math.floor(now / WINDOW_SECONDS);
    const key = `rate:reports:${customerId}:${window}`;
    const [[error, count]] = await redis.multi().incr(key).expire(key, WINDOW_SECONDS).exec();
    if (error) throw error;
    return count <= LIMIT ? 0 : Math.ceil((window + 1) * WINDOW_SECONDS - now);
  }

  async function order(req, res) {
    const { customerId, month } = await readJson(req);
    const wait = await secondsToWait(customerId);
    if (wait > 0) return send(res, 429, { error: 'too many requests' }, { 'retry-after': wait });

    const id = `${customerId}-${month}`;
    if (await redis.exists(`report:${id}`)) return send(res, 200, { id, status: 'done' });

    const earlier = await queue.getJob(id);
    if (earlier && (await earlier.isFailed())) await earlier.retry();
    else {
      // The id makes a repeated order harmless; a completed job must not keep it busy.
      await queue.add('build', { customerId, month }, { jobId: id, attempts: 3, removeOnComplete: true });
    }
    return send(res, 202, { id, status: 'queued' });
  }

  async function status(id, res) {
    const report = await redis.get(`report:${id}`);
    if (report) return send(res, 200, { id, status: 'done', report: JSON.parse(report) });

    const job = await queue.getJob(id);
    if (!job) return send(res, 404, { error: 'unknown report' });
    return send(res, 200, { id, status: (await job.isFailed()) ? 'failed' : 'queued' });
  }

  return async function handler(req, res) {
    if (req.method === 'POST' && req.url === '/reports') return order(req, res);
    if (req.method === 'GET' && req.url.startsWith('/reports/')) {
      return status(req.url.slice('/reports/'.length), res);
    }
    return send(res, 404, { error: 'not found' });
  };
}
