import { GetPolicyCommand, GetPolicyVersionCommand } from '@aws-sdk/client-iam';

const NAME = 'op-iam-orders-producer';
const QUEUE = 'arn:aws:sqs:us-east-1:123456789012:op-iam-orders';

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const arn = `arn:aws:iam::${ctx.account}:policy/${NAME}`;
  const p = await ctx.safe(() => ctx.aws.iam.send(new GetPolicyCommand({ PolicyArn: arn })));
  if (!t.ok(p, `The policy ${NAME} is in IAM`, `There is no policy named ${NAME} in IAM. Did you send a CreatePolicyCommand with that PolicyName?`)) return;
  const v = await ctx.aws.iam.send(new GetPolicyVersionCommand({ PolicyArn: arn, VersionId: p.Policy.DefaultVersionId }));
  const doc = ctx.decodePolicy(v.PolicyVersion.Document);
  t.ok(ctx.allows(doc, 'sqs:SendMessage', QUEUE), 'Sending to op-iam-orders is allowed', `Sending is denied. The Resource should be ${QUEUE} and the Action sqs:SendMessage.`);
  t.ok(['sqs:ReceiveMessage', 'sqs:DeleteMessage', 'sqs:PurgeQueue'].every((a) => !ctx.allows(doc, a, QUEUE)), 'Reading, deleting and purging are denied', 'The policy allows more than sending. Only sqs:SendMessage is needed.');
  t.ok(!ctx.allows(doc, 'sqs:SendMessage', 'arn:aws:sqs:us-east-1:123456789012:op-iam-payments'), 'Other queues are denied', 'The policy allows other queues. Use the full ARN of op-iam-orders, without wildcards.');
}
