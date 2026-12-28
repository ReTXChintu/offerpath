export const main = 'compose.yaml';

const secretsOf = (svc) => (svc?.secrets ?? []).map((s) => (typeof s === 'string' ? s : s.source));
const PATH = '/run/secrets/db_password';

export default async function check(ctx, t) {
  const c = await ctx.compose();
  if (!c) return;
  const { rules } = ctx;
  const { api, db } = c.data.services ?? {};
  if (!api || !db) return t.fail('There are api and db services', 'Keep the api and db services.');

  const decl = c.data.secrets?.db_password;
  t.ok(decl, 'The secret db_password is declared', 'Add a top-level secrets key with db_password under it.');
  if (decl) t.equal((decl.file ?? '').replace(/^\.\//, ''), 'secrets/db_password.txt', 'It comes from ./secrets/db_password.txt',
    'Give the secret a file key with the path ./secrets/db_password.txt.');

  const dbEnv = rules.envOf(db);
  t.ok(secretsOf(db).includes('db_password'), 'db uses the secret', 'List db_password under secrets in the db service.');
  t.equal(dbEnv.POSTGRES_PASSWORD_FILE ?? null, PATH, 'db reads the password from the secret file',
    `Set POSTGRES_PASSWORD_FILE to ${PATH}.`);
  t.ok(!('POSTGRES_PASSWORD' in dbEnv), 'POSTGRES_PASSWORD is gone', 'Remove POSTGRES_PASSWORD: the _FILE variable replaces it.');

  const apiEnv = rules.envOf(api);
  t.ok(secretsOf(api).includes('db_password'), 'api uses the secret', 'List db_password under secrets in the api service too.');
  t.equal(apiEnv.DB_PASSWORD_FILE ?? null, PATH, 'api gets DB_PASSWORD_FILE', `Set DB_PASSWORD_FILE to ${PATH}.`);
  const pass = /:\/\/[^:/@\s]+:([^@\s]+)@/.exec(apiEnv.DATABASE_URL ?? '');
  t.ok(!pass, 'DATABASE_URL has no password', 'Drop the password from DATABASE_URL: the app reads it from the secret file.');
}
