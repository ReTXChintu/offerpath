export default async function check(ctx, t) {
  const d = ctx.dockerfile();
  if (!d) return;
  const { df } = ctx;
  t.ok(d.stages.length === 3, 'There are three stages', `There are ${d.stages.length} stages: add a deps stage before build.`);
  const final = df.finalStage(d);
  const byName = (n) => d.stages.find((s) => s.name === n);
  const deps = byName('deps');
  const build = byName('build');
  t.ok(deps && df.runs(deps, /npm\s+ci\b.*--omit[= ]dev/).length, 'The deps stage installs production dependencies',
    'Add a stage named deps that copies the package files and runs npm ci --omit=dev.');
  t.ok(build && df.runs(build, /npm\s+run\s+build/).length, 'The build stage runs the build');
  const from = df.copiesFrom(final);
  t.ok(deps && from.some((c) => c.from === deps.index && c.sources.includes('/app/node_modules')), 'node_modules comes from deps',
    'Copy /app/node_modules from the deps stage.');
  t.ok(build && from.some((c) => c.from === build.index && c.sources.includes('/app/dist')), 'dist comes from build');
  const npm = df.runs(final, /\bnpm\b/)[0];
  t.ok(!npm, 'The final stage runs no npm', `The final stage still runs npm${ctx.at(npm?.line)}. Its node_modules comes from deps.`);
  t.equal(df.envOf(final).NODE_ENV ?? null, 'production', 'NODE_ENV is production');
  t.equal(df.last(final, 'CMD')?.json ?? null, ['node', 'dist/main.js'], 'It starts node dist/main.js');
}
