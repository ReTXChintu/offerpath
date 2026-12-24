const DB = 'postgres://app:secret@db:5432/app';

function tryLoad(mod, env) {
  try {
    return { value: mod.loadConfig(env) };
  } catch (error) {
    return { error };
  }
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['loadConfig']);
  if (!mod) return;
  const full = tryLoad(mod, { PORT: '8080', DATABASE_URL: DB, NODE_ENV: 'production', DEBUG: 'true' });
  if (full.error) return t.fail('A good environment loads', `It threw: ${full.error.message}`);
  t.equal({ ...full.value }, { port: 8080, databaseUrl: DB, nodeEnv: 'production', debug: true }, 'A good environment gives typed values (port is a number)');
  t.ok(Object.isFrozen(full.value), 'The config is frozen', 'Freeze the config object, so no code changes it at runtime.');
  const defaults = tryLoad(mod, { DATABASE_URL: DB });
  t.equal(defaults.value && { ...defaults.value }, { port: 3000, databaseUrl: DB, nodeEnv: 'development', debug: false }, 'Defaults: port 3000, development, debug false');
  const falsy = tryLoad(mod, { DATABASE_URL: DB, DEBUG: 'false' });
  t.equal(falsy.value?.debug, false, "DEBUG='false' means false", "Boolean('false') is true: every env value is a string. Compare with the string 'true'.");
  const noDb = tryLoad(mod, {});
  t.ok(noDb.error instanceof Error && /^Invalid config:/.test(noDb.error.message) && noDb.error.message.includes('DATABASE_URL'),
    'A missing DATABASE_URL throws "Invalid config: … DATABASE_URL …"',
    noDb.error ? `The message was "${noDb.error.message}".` : 'It did not throw. DATABASE_URL is required.');
  const badPort = tryLoad(mod, { DATABASE_URL: DB, PORT: 'abc' });
  t.ok(badPort.error && badPort.error.message.includes('PORT'), "PORT='abc' throws, naming PORT", badPort.error ? `The message was "${badPort.error.message}".` : "PORT='abc' was accepted. Number('abc') is NaN; check that it is a whole number in range.");
  const zeroPort = tryLoad(mod, { DATABASE_URL: DB, PORT: '70000' });
  t.ok(zeroPort.error && zeroPort.error.message.includes('PORT'), 'PORT=70000 is out of range', 'PORT=70000 was accepted; the highest port is 65535.');
  const mysql = tryLoad(mod, { DATABASE_URL: 'mysql://x' });
  t.ok(mysql.error && mysql.error.message.includes('DATABASE_URL'), 'A non-Postgres URL throws', 'mysql://x was accepted. It must start with postgres:// or postgresql://.');
  const many = tryLoad(mod, { PORT: 'x', NODE_ENV: 'staging' });
  const msg = many.error?.message ?? '';
  t.ok(['PORT', 'DATABASE_URL', 'NODE_ENV'].every((k) => msg.includes(k)), 'One error names every bad variable at once',
    many.error ? `The message only names some of them: "${msg}". Collect all problems, then throw once.` : 'It did not throw.');
}
