export const main = 'compose.yaml';

const envFiles = (svc) => [].concat(svc?.env_file ?? []).map((f) => (typeof f === 'string' ? f : f.path)).map((f) => f.replace(/^\.\//, ''));

export default async function check(ctx, t) {
  const c = await ctx.compose();
  if (!c) return;
  const { rules } = ctx;
  const { api, db } = c.data.services ?? {};
  if (!api || !db) return t.fail('There are api and db services', 'Keep the api and db services.');

  const leaks = [];
  for (const [name, svc] of Object.entries(c.data.services)) {
    for (const [k, v] of Object.entries(rules.envOf(svc))) {
      if (rules.SECRET_NAME.test(k) && rules.literal(v)) leaks.push(`${name}.${k}${ctx.at(c.line(['services', name, 'environment', k]))}`);
      const pass = /:\/\/[^:/@\s]+:([^@\s]+)@/.exec(v ?? '');
      if (pass && rules.literal(pass[1])) leaks.push(`the password in ${name}.${k}${ctx.at(c.line(['services', name, 'environment', k]))}`);
    }
  }
  t.ok(!leaks.length, 'No secret is written in compose.yaml', `Written out: ${leaks.join(', ')}. Anyone who reads the repo can read it.`);

  const pw = rules.interpolations(rules.envOf(db).POSTGRES_PASSWORD);
  const v = pw.find((i) => i.name === 'POSTGRES_PASSWORD');
  t.ok(v, "db's password comes from the POSTGRES_PASSWORD variable", 'Set POSTGRES_PASSWORD to the variable of the same name.');
  if (v) t.ok(v.op === ':?' || v.op === '?', 'A missing password stops Compose with an error',
    `\${POSTGRES_PASSWORD} without a check gives an empty password when the variable is not set. Use the :? form with a message.`);

  const url = rules.envOf(api).DATABASE_URL ?? '';
  t.ok(rules.interpolations(url).some((i) => i.name === 'POSTGRES_PASSWORD'), "api's DATABASE_URL uses the same variable",
    'Put the variable in the password part of DATABASE_URL.');

  t.ok(envFiles(api).includes('api.env'), 'api loads api.env', 'Add env_file: api.env to the api service.');
  t.ok(!('JWT_SECRET' in rules.envOf(api)), 'JWT_SECRET is not in environment', 'Move JWT_SECRET out of environment and into api.env.');
}
