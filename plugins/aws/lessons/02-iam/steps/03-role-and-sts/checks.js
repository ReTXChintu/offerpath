import { GetRoleCommand, GetRolePolicyCommand } from '@aws-sdk/client-iam';

const RoleName = 'op-iam-thumbnailer';
const LOG_ACTIONS = ['logs:CreateLogGroup', 'logs:CreateLogStream', 'logs:PutLogEvents'];

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const r = await ctx.safe(() => ctx.aws.iam.send(new GetRoleCommand({ RoleName })));
  if (!t.ok(r, `The role ${RoleName} exists`, `There is no role ${RoleName}. Did CreateRoleCommand run with that RoleName?`)) return;
  const trust = ctx.asArray(ctx.decodePolicy(r.Role.AssumeRolePolicyDocument)?.Statement);
  t.ok(
    trust.some((s) => s.Effect === 'Allow' && ctx.asArray(s.Principal?.Service).includes('lambda.amazonaws.com') && ctx.asArray(s.Action).includes('sts:AssumeRole')),
    'The trust policy lets lambda.amazonaws.com assume the role',
    'The trust policy needs a statement with Effect Allow, Principal { Service: "lambda.amazonaws.com" } and Action "sts:AssumeRole".',
  );
  const inline = await ctx.safe(() => ctx.aws.iam.send(new GetRolePolicyCommand({ RoleName, PolicyName: 'write-logs' })));
  if (t.ok(inline, 'The inline policy write-logs is on the role', 'There is no inline policy "write-logs" on the role. Add it with PutRolePolicyCommand.')) {
    const actions = ctx.asArray(ctx.decodePolicy(inline.PolicyDocument)?.Statement)
      .filter((s) => s.Effect === 'Allow')
      .flatMap((s) => ctx.asArray(s.Action));
    t.ok(
      LOG_ACTIONS.every((a) => actions.includes(a)) && !actions.some((a) => a.includes('*')),
      'write-logs allows exactly the three log actions',
      `write-logs should allow ${LOG_ACTIONS.join(', ')}, with no wildcards. Got ${ctx.show(actions)}.`,
    );
  }
  const res = run.value ?? {};
  t.equal(res.roleArn, r.Role.Arn, 'roleArn is the role’s ARN', `Return { roleArn }: the Arn of the Role that CreateRole gave back. Got ${ctx.show(res.roleArn)}.`);
  t.ok(typeof res.accessKeyId === 'string' && res.accessKeyId.startsWith('ASIA'), 'accessKeyId is a temporary key (ASIA…)', `Return { accessKeyId } from the AssumeRole Credentials: temporary key ids start with ASIA. Got ${ctx.show(res.accessKeyId)}.`);
  t.ok(res.expiration, 'expiration is returned', 'Return { expiration }: the Expiration of the Credentials.');
  t.ok(ctx.used('AssumeRoleCommand') > 0, 'You assumed the role with STS', 'Send an AssumeRoleCommand with the role’s ARN.');
  const leaked = /secret/i.test(JSON.stringify(res)) || ctx.logs().some((l) => /secret/i.test(l));
  t.ok(!leaked, 'The secret key is not logged or returned', 'The SecretAccessKey is in your logs or your return value. Never log or return secrets.');
}
