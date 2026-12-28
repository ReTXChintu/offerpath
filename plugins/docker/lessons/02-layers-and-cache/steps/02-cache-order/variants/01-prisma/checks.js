const isWhole = (src) => ['.', './', '*'].includes(src);
const clean = (s) => s.replace(/^\.\//, '').replace(/\/$/, '');

export default async function check(ctx, t) {
  const d = ctx.dockerfile();
  if (!d) return;
  const { df } = ctx;
  const stage = df.finalStage(d);
  const install = df.runs(stage, /\bnpm\s+ci\b/)[0];
  const generate = df.runs(stage, /prisma\s+generate/)[0];
  const build = df.runs(stage, /npm\s+run\s+build/)[0];
  if (!install || !generate || !build)
    return t.fail('npm ci, prisma generate and the build all run', 'Keep the three RUN steps: npm ci, npx prisma generate and npm run build.');
  const whole = df.all(stage, 'COPY').find((c) => c.sources.some(isWhole));
  const p = (i) => df.pos(stage, i);
  const early = df.all(stage, 'COPY').filter((c) => p(c) < p(install)).flatMap((c) => c.sources.map(clean));
  t.ok(!early.some(isWhole), 'The whole project is not copied before npm ci',
    'Copy only the package files and the prisma folder before the install.');
  t.ok(early.some((s) => /^package/.test(s)), 'The package files come before npm ci');
  const prismaCopy = df.all(stage, 'COPY').find((c) => c.sources.map(clean).includes('prisma'));
  t.ok(prismaCopy && p(prismaCopy) < p(generate) && (!whole || p(prismaCopy) < p(whole)), 'The prisma folder is copied on its own, before prisma generate',
    'prisma generate needs prisma/schema.prisma. Copy that folder on its own before generating, so the client is rebuilt only when the schema changes.');
  t.ok(p(install) < p(generate), 'prisma generate runs after npm ci', 'The prisma CLI comes from node_modules: install first.');
  t.ok(whole && p(generate) < p(whole), 'The rest is copied after prisma generate',
    'Move the copy of the whole project below prisma generate.');
  t.ok(whole && p(whole) < p(build), 'The build runs after the source is copied');
}
