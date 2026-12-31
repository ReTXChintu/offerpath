const NAMES = ['DATABASE_URL', 'PORT', 'MAIL_ENABLED'];
const setEnv = (values) => {
  for (const n of NAMES) delete process.env[n];
  Object.assign(process.env, values);
};

export default async function check(ctx, t) {
  const good = { DATABASE_URL: 'postgres://db/jobs' };
  setEnv(good);
  const { validate } = ctx.load('validate', 'AppModule');
  const pick = (c) => c && Object.fromEntries(NAMES.map((n) => [n, c[n]]));
  t.equal(
    pick(validate({ ...good, PORT: '8080', MAIL_ENABLED: 'true' })),
    { DATABASE_URL: 'postgres://db/jobs', PORT: 8080, MAIL_ENABLED: true },
    'Good values come back with real types',
  );
  t.equal(pick(validate(good)), { ...good, PORT: 3000, MAIL_ENABLED: false }, 'Missing optional values get their defaults');
  t.equal(pick(validate({ ...good, MAIL_ENABLED: 'false' }))?.MAIL_ENABLED, false, 'The text "false" becomes false');

  const complaint = async (env) => (await ctx.attempt(() => validate(env))).error?.message ?? 'no error';
  for (const [env, name] of [
    [{}, 'DATABASE_URL'],
    [{ DATABASE_URL: 'mysql://db' }, 'DATABASE_URL'],
    [{ ...good, PORT: 'abc' }, 'PORT'],
    [{ ...good, PORT: '70000' }, 'PORT'],
    [{ ...good, MAIL_ENABLED: 'yes' }, 'MAIL_ENABLED'],
  ]) {
    const said = await complaint(env);
    t.ok(said.includes(name), `${JSON.stringify(env)} is refused, naming ${name}`, `Expected an error that names ${name}, got: ${said}`);
  }
  const all = await complaint({ PORT: '0', MAIL_ENABLED: 'yes' });
  t.ok(NAMES.every((n) => all.includes(n)), 'Three problems are reported in one error', `The error only says: ${all}`);

  setEnv({ ...good, PORT: '8080' });
  const app = await ctx.app(ctx.load('AppModule').AppModule);
  t.equal((await app.http.get('/settings')).body, { port: 8080, mail: false }, 'ConfigService answers the converted values');

  setEnv({ PORT: 'abc' });
  const bad = await ctx.attempt(() => ctx.app(ctx.load('AppModule').AppModule, { quiet: true }));
  t.ok(bad.error, 'With a bad configuration the app does not start', 'It started without a DATABASE_URL. Is validate given to ConfigModule.forRoot?');
  setEnv({});
}
