const PACKAGE = /^(\.\/)?(package\.json|package-lock\.json|package\*\.json|package-lock\*\.json)$/;
const isWhole = (src) => ['.', './', '*'].includes(src);

export default async function check(ctx, t) {
  const d = ctx.dockerfile();
  if (!d) return;
  const { df } = ctx;
  const stage = df.finalStage(d);
  const install = df.runs(stage, /\bnpm\s+ci\b/)[0];
  if (!install) return t.fail('npm ci still runs', 'Keep the RUN npm ci --omit=dev step.');
  const at = df.pos(stage, install);
  const copies = df.all(stage, 'COPY');
  const before = copies.filter((c) => df.pos(stage, c) < at);
  const after = copies.filter((c) => df.pos(stage, c) > at);

  const early = before.find((c) => c.sources.some(isWhole));
  t.ok(!early, 'The whole project is not copied before npm ci',
    `"COPY ${early?.rest}"${ctx.at(early?.line)} copies every file before the install, so any code change runs npm ci again.`);
  const extra = before.flatMap((c) => c.sources).filter((s) => !PACKAGE.test(s) && !isWhole(s));
  t.ok(!extra.length, 'Only the package files come before npm ci',
    `${extra.join(', ')} is copied before the install. Copy only package.json and package-lock.json there.`);
  const sources = before.flatMap((c) => c.sources);
  t.ok(sources.some((s) => /package(-lock)?\*?\.json$/.test(s) && /lock|\*/.test(s)) && sources.some((s) => /package\*?\.json$/.test(s)),
    'package.json and package-lock.json are copied first',
    'Before npm ci, copy both package.json and package-lock.json (npm ci needs the lock file).');
  t.ok(after.some((c) => c.sources.some(isWhole)), 'The rest of the project is copied after npm ci',
    'After the install, copy the rest of the project with a COPY of the whole folder.');
  const cmd = df.last(stage, 'CMD');
  t.equal(cmd?.json ?? null, ['node', 'src/server.js'], 'CMD is unchanged');
}
