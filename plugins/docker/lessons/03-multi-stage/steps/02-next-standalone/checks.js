const WANT = [
  ['/app/.next/standalone', '/app'],
  ['/app/.next/static', '/app/.next/static'],
  ['/app/public', '/app/public'],
];

export default async function check(ctx, t) {
  const d = ctx.dockerfile();
  if (!d) return;
  const { df } = ctx;
  if (d.stages.length < 2) return t.fail('There are two stages', 'Keep the build stage and the final stage.');
  const final = df.finalStage(d);
  const from = df.copiesFrom(final);
  const whole = from.find((c) => c.sources.includes('/app'));
  t.ok(!whole, 'The final stage does not copy the whole /app',
    `"COPY ${whole?.ins.rest}"${ctx.at(whole?.ins.line)} brings the source, every dependency and the build cache. Copy only the three folders.`);
  for (const [src, dest] of WANT) {
    const c = from.find((x) => x.sources.includes(src));
    if (!c) t.fail(`${src} is copied`, `Copy ${src} from the build stage${src.endsWith('standalone') ? ': it holds server.js and the traced node_modules' : ''}.`);
    else t.equal(c.dest, dest, `${src} lands in ${dest}`, `It lands in ${c.dest}${ctx.at(c.ins.line)}.`);
  }
  const env = df.envOf(final);
  t.equal(env.NODE_ENV ?? null, 'production', 'NODE_ENV is production');
  t.equal(env.HOSTNAME ?? null, '0.0.0.0', 'HOSTNAME is 0.0.0.0',
    'Set HOSTNAME=0.0.0.0: the server must listen on every interface inside the container.');
  const cmd = df.last(final, 'CMD');
  t.equal(cmd?.json ?? null, ['node', 'server.js'], 'It starts node server.js',
    cmd?.json?.includes('npm') ? 'npm start needs the whole project and next itself. The standalone server is node server.js.' : undefined);
}
