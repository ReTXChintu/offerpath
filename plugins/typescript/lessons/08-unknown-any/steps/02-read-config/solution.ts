type Config = { port: number; host: string };

function readConfig(json: string): Config {
  const data: unknown = JSON.parse(json);
  if (typeof data !== 'object' || data === null) throw new Error('Invalid config');

  if (!('port' in data)) throw new Error('Invalid config: port');
  const port = data.port;
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid config: port');
  }

  let host = 'localhost';
  if ('host' in data) {
    if (typeof data.host !== 'string' || data.host === '') throw new Error('Invalid config: host');
    host = data.host;
  }
  return { port, host };
}
