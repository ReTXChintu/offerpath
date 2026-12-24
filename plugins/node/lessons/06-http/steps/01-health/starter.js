import http from 'node:http';

export function buildServer() {
  return http.createServer((req, res) => {
    res.end('ok');
  });
}
