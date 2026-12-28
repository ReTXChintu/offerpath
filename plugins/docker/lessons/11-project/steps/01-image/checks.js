const isWhole = (s) => ['.', './', '*'].includes(s);
const NODE = /^(node|1000)(:(node|1000))?$/;

export default async function check(ctx, t) {
  const d = ctx.dockerfile();
  const ig = ctx.dockerignore();
  if (d) dockerfile(ctx, t, d);
  if (ig) {
    const sent = ['node_modules/express/index.js', '.git/HEAD', 'dist/server.js', 'coverage/lcov.info', '.env', '.env.production'].filter((f) => !ig.ignored(f));
    t.ok(!sent.length, '.dockerignore leaves out dependencies, git, build output and env files', `Still sent: ${sent.join(', ')}.`);
    const kept = ['package.json', 'package-lock.json', 'src/server.ts', 'tsconfig.json', '.env.example'].filter((f) => ig.ignored(f));
    t.ok(!kept.length, '.dockerignore keeps the source and .env.example', `Left out but needed: ${kept.join(', ')}.`);
  }
}

function dockerfile(ctx, t, d) {
  const { df } = ctx;
  const bad = d.stages.filter((s) => s.fromStage === undefined && (df.floatingTag(s.parsedImage) || !/alpine|slim/.test(s.parsedImage.tag ?? '')));
  t.ok(!bad.length, 'Every stage starts from a pinned, small image', `"FROM ${bad[0]?.image}"${ctx.at(bad[0]?.line)}: use node:22-alpine.`);
  const build = d.stages.find((s) => s.name === 'build');
  if (!build || d.stages.length < 2) return t.fail('A build stage and a final stage', 'Split the file into a stage named build and a final stage.');
  t.pass('A build stage and a final stage');
  const final = df.finalStage(d);
  const p = (s, i) => df.pos(s, i);

  const install = df.runs(build, /\bnpm\s+ci\b/)[0];
  const whole = df.all(build, 'COPY').find((c) => c.sources.some(isWhole));
  const early = df.all(build, 'COPY').filter((c) => install && p(build, c) < p(build, install));
  t.ok(install && whole && p(build, install) < p(build, whole) && early.some((c) => c.sources.some((s) => /package/.test(s))),
    'The build stage installs before it copies the source',
    'In the build stage: copy the package files, run npm ci, then copy the rest. npm install there? Use npm ci.');
  t.ok(df.runs(build, /npm\s+run\s+build/).length, 'The build stage compiles the TypeScript');

  t.equal(df.envOf(final).NODE_ENV ?? null, 'production', 'The final stage sets NODE_ENV=production');
  const prod = df.runs(final, /\bnpm\s+ci\b/);
  t.ok(prod.length && prod.every((r) => /--omit[= ]dev/.test(df.commandText(r))), 'The final stage has production dependencies only',
    'Run npm ci --omit=dev in the final stage.');
  const dist = df.copiesFrom(final).find((c) => c.from === build.index && c.sources.includes('/app/dist'));
  t.ok(dist && dist.dest === '/app/dist', 'dist comes from the build stage into /app/dist', 'Copy /app/dist from the build stage to ./dist.');
  t.ok(dist && NODE.test(String(df.flag(dist.ins, 'chown') ?? '')), 'dist belongs to node', 'Add --chown=node:node to that COPY.');
  const src = df.all(final, 'COPY').find((c) => c.fromStage === undefined && c.sources.some(isWhole));
  t.ok(!src, 'The final stage has no source code', `"COPY ${src?.rest}"${ctx.at(src?.line)} ships the source. Only dist is needed.`);

  const user = df.last(final, 'USER');
  const cmd = df.last(final, 'CMD');
  t.ok(user && NODE.test(user.value) && cmd && p(final, user) < p(final, cmd), 'It runs as node', 'Add USER node before CMD.');
  t.ok(df.last(final, 'EXPOSE')?.ports.some((x) => x.split('/')[0] === '3000'), 'Port 3000 is documented');

  const hc = df.last(final, 'HEALTHCHECK');
  const text = df.commandText(hc);
  t.ok(hc && !hc.healthcheck?.none && /127\.0\.0\.1:3000\/health|localhost:3000\/health/.test(text) && !/\bcurl\b/.test(text)
    && hc.options?.interval && hc.options?.timeout, 'A healthcheck that works on Alpine',
    !hc ? 'Add a HEALTHCHECK.' : /\bcurl\b/.test(text) ? 'Alpine has no curl: use wget or node.' : 'The healthcheck needs --interval, --timeout and the /health URL on port 3000.');
  if (!cmd) return t.fail('CMD starts the app');
  t.ok(cmd.form === 'exec', 'CMD is in exec form', cmd.looksJson ? 'CMD is not valid JSON: use double quotes.' : 'Write CMD as a JSON array.');
  if (cmd.form === 'exec') t.equal(cmd.json, ['node', 'dist/server.js'], 'CMD runs node dist/server.js');
}
