const DURATION = /^\d+(\.\d+)?(ms|s|m|h)$/;

export default async function check(ctx, t) {
  const d = ctx.dockerfile();
  if (!d) return;
  const { df } = ctx;
  const stage = df.finalStage(d);
  const hc = df.last(stage, 'HEALTHCHECK');
  if (!hc || hc.healthcheck?.none) return t.fail('There is a HEALTHCHECK', 'Add a HEALTHCHECK to the final stage.');
  const text = df.commandText(hc);
  t.ok(/127\.0\.0\.1:3000\/health\b|localhost:3000\/health\b/.test(text), 'It calls the /health endpoint on port 3000',
    `The command "${text}" should call http://127.0.0.1:3000/health.`);
  const alpine = /alpine/.test(stage.parsedImage.tag ?? '');
  const hasCurl = df.runs(stage, /apk\s+add\b.*\bcurl\b/).length > 0;
  const usesCurl = /\bcurl\b/.test(text);
  t.ok(!(usesCurl && alpine && !hasCurl), 'It uses a tool the image has',
    `node:22-alpine has no curl${ctx.at(hc.line)}, so this check always fails and the container is reported unhealthy. Use BusyBox wget or node.`);
  t.ok(/\bwget\b|\bnode\b/.test(text) || (usesCurl && hasCurl), 'The check runs wget or node', 'Use wget (BusyBox) or a node script.');
  const opts = hc.options ?? {};
  for (const name of ['interval', 'timeout', 'start-period']) {
    const v = opts[name];
    t.ok(typeof v === 'string' && DURATION.test(v), `--${name} is set`,
      v === undefined ? `Add --${name} (a duration such as 30s).` : `--${name}=${v} is not a duration. Write a number with s, m or ms, like 30s.`);
  }
  t.ok(/^\d+$/.test(String(opts.retries ?? '')), '--retries is set', 'Add --retries=3: failures in a row before the container is unhealthy.');
  if (hc.healthcheck.form === 'shell')
    t.ok(/\|\|\s*exit\s+1\s*$/.test(text.trim()), 'A failure exits with code 1',
      'End the shell command with || exit 1: Docker reads 1 as unhealthy, and other codes are reserved.');
}
