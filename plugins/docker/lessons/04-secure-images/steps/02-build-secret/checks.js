const SECRET = /(TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|AUTH)/i;

export default async function check(ctx, t) {
  const d = ctx.dockerfile();
  if (!d) return;
  const { df } = ctx;
  const vars = d.instructions.filter((i) => i.cmd === 'ARG' || i.cmd === 'ENV')
    .flatMap((i) => (i.pairs ?? []).map((p) => ({ ...p, ins: i })))
    .filter((p) => SECRET.test(p.key));
  t.ok(!vars.length, 'No ARG or ENV holds the token',
    vars.map((v) => `${v.ins.cmd} ${v.key}${ctx.at(v.ins.line)}`).join(', ') + ' keeps the token in the image history or its environment.');
  const writes = d.instructions.filter((i) => i.cmd === 'RUN' && /\.npmrc/.test(df.commandText(i)) && !(i.mounts ?? []).some((m) => m.type === 'secret'));
  const copies = d.instructions.filter((i) => (i.cmd === 'COPY' || i.cmd === 'ADD') && i.sources.some((s) => /\.npmrc$/.test(s)));
  t.ok(!writes.length && !copies.length, 'No .npmrc is written or copied into a layer',
    `${[...writes, ...copies].map((i) => `${i.cmd}${ctx.at(i.line)}`).join(', ')} puts the token in a file in the image. Even a later rm leaves it in a layer.`);

  const install = d.instructions.find((i) => i.cmd === 'RUN' && /\bnpm\s+ci\b/.test(df.commandText(i)));
  if (!install) return t.fail('npm ci still runs', 'Keep npm ci --omit=dev.');
  const secret = (install.mounts ?? []).find((m) => m.type === 'secret');
  if (!secret) return t.fail('npm ci gets the token from a secret mount', `Add a secret mount to the npm ci RUN${ctx.at(install.line)}.`);
  t.equal(secret.id ?? null, 'npmrc', 'The secret id is npmrc', 'The id is the name docker build --secret uses. Set id=npmrc.');
  const target = secret.target ?? secret.dst ?? secret.destination ?? null;
  t.equal(target, '/root/.npmrc', 'The secret is mounted at /root/.npmrc',
    target ? `It is mounted at ${target}. npm reads the user config from root's home, /root/.npmrc.` : 'Without a target the secret appears at /run/secrets/npmrc, where npm does not look. Set target=/root/.npmrc.');
  if (!d.directives.syntax) t.info('A syntax line helps', 'Tip: start the file with "# syntax=docker/dockerfile:1" to use the latest stable Dockerfile syntax.');
}
