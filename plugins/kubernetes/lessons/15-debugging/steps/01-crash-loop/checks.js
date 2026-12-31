export default async function check(ctx, t) {
  const boot = (a) => {
    const line = [...(a.command ?? ['node', 'dist/server.js']), ...(a.args ?? [])].join(' ');
    const file = /^(?:\S*\/)?node\s+(?:\.\/)?(\S+)$/.exec(line)?.[1]?.replace(/^\/app\//, '');
    if (!file) return { code: 1, log: `Error: can't run "${line}"` };
    if (file !== 'dist/server.js') return { code: 1, log: ['node:internal/modules/cjs/loader:1228', '  throw err;', '', `Error: Cannot find module '/app/${file}'`, "  code: 'MODULE_NOT_FOUND'"] };
    for (const k of ['SMTP_HOST', 'SMTP_PORT']) if (!a.env[k]) return { code: 1, log: ['Invalid configuration', `  ${k}: required, but it is not set`, `  variables that start with SMTP: ${Object.keys(a.env).filter((x) => x.startsWith('SMTP')).join(', ') || 'none'}`] };
    return null;
  };
  const c = ctx.cluster({ images: { 'ghcr.io/acme/notifications:1.6.0': ctx.app({ startMs: 800, boot }) } });
  if (!ctx.apply(c)) return;
  const d = ctx.need('Deployment', 'notifications');
  if (!d) return;
  c.run(90_000);
  ctx.show('kubectl get pods', c.kubectl.get('Pod'));
  const pods = c.pods({ app: 'notifications' });
  const bad = pods.find((p) => !c.isReady(p));
  const s = (bad ?? pods[0]).status.containers[0];
  if (bad) {
    const log = c.kubectl.logs(bad, { previous: true });
    ctx.show(`kubectl logs ${bad.metadata.name} --previous`, log.length ? log : ['(nothing)']);
  }
  const started = !/Cannot find module|can't run/.test((s.previousLogs ?? s.logs).join('\n'));
  t.ok(started && (s.env || !bad), 'The start command works', s.state.message && !s.last ? s.state.message : (s.previousLogs ?? s.logs).find((l) => /Error/.test(l)));
  t.ok(!bad && pods.length === 2, 'Both pods run and stay up', s.last ? `Exit code ${s.last.exitCode}, ${s.restarts} restarts. The log of the last run is below.` : s.state.message);
  if (bad) return;
  t.equal([s.env.SMTP_HOST, s.env.SMTP_PORT], ['smtp.example.com', '587'], 'The app has the right mail server');
  t.ok(!JSON.stringify(d.raw).includes('smtp.example.com'), 'The address is still in the ConfigMap', 'Fix the ConfigMap instead of writing the value into the Deployment.');
}
