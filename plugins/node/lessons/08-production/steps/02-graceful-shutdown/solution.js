import http from 'node:http';

export async function closeDb() {
  await new Promise((resolve) => setTimeout(resolve, 20));
  console.log('db closed');
}

export function start() {
  const server = http.createServer((req, res) => {
    if (req.url === '/slow') {
      setTimeout(() => res.end('done'), 300);
      return;
    }
    res.end('ok');
  });
  process.once('SIGTERM', () => {
    setTimeout(() => process.exit(1), 5000).unref();
    server.close(async () => {
      await closeDb();
      process.exit(0);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}
