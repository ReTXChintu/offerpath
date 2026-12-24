type Config = { port: number; host: string };

function readConfig(json: string): Config {
  const data = JSON.parse(json);
  return { port: data.port, host: data.host };
}
