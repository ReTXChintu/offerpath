import { CreateSecretCommand } from '@aws-sdk/client-secrets-manager';
import { GetParameterCommand, PutParameterCommand } from '@aws-sdk/client-ssm';

const PASSWORD = 'S3cr3t-Pa55-xyz';

export async function setup(ctx) {
  await ctx.aws.secrets.send(
    new CreateSecretCommand({
      Name: 'op-ops-db',
      SecretString: JSON.stringify({ username: 'orders_app', password: PASSWORD, host: 'orders-db.internal', port: 5432 }),
    }),
  );
  await ctx.aws.ssm.send(new PutParameterCommand({ Name: '/op-ops/app/LOG_LEVEL', Value: 'info', Type: 'String' }));
  await ctx.aws.ssm.send(new PutParameterCommand({ Name: '/op-ops/app/FEATURE_NEW_CHECKOUT', Value: 'true', Type: 'String' }));
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const r = run.value ?? {};
  const db = r.db ?? {};
  t.ok(db.host === 'orders-db.internal' && db.port === 5432 && db.user === 'orders_app' && db.password === PASSWORD, 'db comes from the secret', `db should be { host, port, user, password } from the secret; got ${ctx.show({ ...db, password: db.password ? '***' : db.password })}.`);
  t.equal(r.logLevel, 'info', 'logLevel is "info" (from Parameter Store)', `Expected logLevel "info", got ${ctx.show(r.logLevel)}.`);
  t.equal(r.newCheckout, true, 'newCheckout is the boolean true', `newCheckout must be the boolean true, not the string "true"; got ${ctx.show(r.newCheckout)}.`);
  t.ok(ctx.used('GetParametersByPathCommand') > 0, 'You read the parameters by path', 'Read the parameters with GetParametersByPathCommand and the path /op-ops/app.');
  const p = await ctx.safe(() => ctx.aws.ssm.send(new GetParameterCommand({ Name: '/op-ops/app/API_URL' })));
  t.equal(p?.Parameter?.Value, 'https://api.example.com', 'The API_URL parameter was created', 'Create /op-ops/app/API_URL = https://api.example.com with PutParameterCommand.');
  t.ok(ctx.logs().length > 0, 'You logged what was loaded', 'Log which config keys were loaded.');
  t.ok(!ctx.logs().some((l) => l.includes(PASSWORD)), 'The password never appears in the logs', 'The database password is in your logs! Log the keys, not the values.');
}
