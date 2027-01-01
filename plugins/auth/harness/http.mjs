// Servers on free ports of 127.0.0.1, and one small HTTP client for the model
// browser, which must be able to set headers fetch() keeps for itself.
import http from 'node:http';

const REQUEST_TIMEOUT_MS = 4000;

/** Starts a server for an Express app (or any request listener): `{ url, port, close }`. */
export async function listen(app) {
  const server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  return {
    port,
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

/** One request to 127.0.0.1: `{ status, headers, setCookies, text }`. Never follows a redirect. */
export function send(port, { method = 'GET', path = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, method, path, headers, agent: false, timeout: REQUEST_TIMEOUT_MS },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            setCookies: res.headers['set-cookie'] ?? [],
            text: Buffer.concat(chunks).toString('utf8'),
          }),
        );
        res.on('error', reject);
      },
    );
    req.on('timeout', () =>
      req.destroy(
        Object.assign(new Error(`No answer to ${method} ${path.split('?')[0]} after ${REQUEST_TIMEOUT_MS / 1000} seconds. Does a handler forget to answer, or a middleware forget next()?`), {
          silent: true,
        }),
      ),
    );
    req.on('error', reject);
    req.end(body);
  });
}
