const isWhole = (s) => ['.', './', '*'].includes(s);

export default async function check(ctx, t) {
  const d = ctx.dockerfile();
  if (!d) return;
  const { df } = ctx;
  if (d.stages.length < 2)
    return t.fail('There are two stages', 'There is only one FROM. Add a build stage (FROM … AS build) and a second FROM for the image you ship.');
  t.pass('There are two stages');
  const final = df.finalStage(d);
  const build = d.stages.slice(0, -1).find((s) => df.runs(s, /npm\s+run\s+build/).length);
  t.ok(build?.name, 'A named build stage runs npm run build',
    build ? `Name the build stage with AS${ctx.at(build.line)}, so COPY --from can point at it by name.` : 'No earlier stage runs npm run build.');
  if (!build) return;

  t.equal(df.envOf(final).NODE_ENV ?? null, 'production', 'The final stage sets NODE_ENV=production',
    'Add ENV NODE_ENV=production to the final stage.');

  const installs = df.runs(final, /\bnpm\s+(ci|install|i)\b/);
  const prodCopy = df.copiesFrom(final).find((c) => c.sources.some((s) => s.endsWith('/node_modules')));
  const prodStage = prodCopy && d.stages[prodCopy.from];
  const prunedThere = prodStage && df.runs(prodStage, /--omit[= ]dev|npm\s+prune/).length;
  const prodOnly = (installs.length && installs.every((r) => /--omit[= ]dev/.test(df.commandText(r)))) || (!installs.length && prunedThere);
  t.ok(prodOnly, 'The final stage has production dependencies only',
    installs.length ? `npm ci in the final stage${ctx.at(installs[0].line)} installs devDependencies too. Add --omit=dev.` : 'The final stage needs its production dependencies: copy the package files and run npm ci --omit=dev.');

  const dist = df.copiesFrom(final).find((c) => c.from === build.index && c.sources.includes('/app/dist'));
  t.ok(dist, 'dist is copied from the build stage',
    `Copy /app/dist from the ${build.name ?? 'build'} stage with COPY --from.`);
  if (dist) t.equal(dist.dest, '/app/dist', 'dist lands in /app/dist', `It lands in ${dist.dest}. With WORKDIR /app, copy it to ./dist.`);

  const source = df.all(final, 'COPY').find((c) => c.fromStage === undefined && c.sources.some(isWhole));
  t.ok(!source, 'The final stage does not copy the source code',
    `"COPY ${source?.rest}"${ctx.at(source?.line)} puts the TypeScript source in the shipped image. Copy only dist from the build stage.`);
  const rebuild = df.runs(final, /npm\s+run\s+build/)[0];
  t.ok(!rebuild, 'The final stage does not build', `The final stage runs the build${ctx.at(rebuild?.line)}: that is the build stage's job.`);
  t.equal(df.last(final, 'CMD')?.json ?? null, ['node', 'dist/main.js'], 'The final stage starts node dist/main.js');
}
