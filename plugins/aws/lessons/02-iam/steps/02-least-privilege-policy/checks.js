import { GetPolicyCommand, GetPolicyVersionCommand } from '@aws-sdk/client-iam';

const NAME = 'op-iam-read-invoices';
const BUCKET = 'op-iam-reports';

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
  t.equal(doc?.Version, '2012-10-17', 'Version is 2012-10-17', `Version must be exactly "2012-10-17", got ${ctx.show(doc?.Version)}.`);
  const obj = (key) => `arn:aws:s3:::${BUCKET}/${key}`;
  t.ok(ctx.allows(doc, 's3:GetObject', obj('invoices/2026/jan.pdf')), 'Reading invoices/2026/jan.pdf is allowed', `Reading an invoice is denied. The Resource should be arn:aws:s3:::${BUCKET}/invoices/* and the Action s3:GetObject.`);
  t.ok(!ctx.allows(doc, 's3:GetObject', obj('salaries/x.pdf')), 'Reading salaries/x.pdf is denied', 'The policy also allows other prefixes, like salaries/. Limit the Resource to invoices/*.');
  t.ok(!ctx.allows(doc, 's3:GetObject', 'arn:aws:s3:::other-bucket/invoices/a.pdf'), 'Other buckets are denied', 'The policy allows other buckets. Put the exact bucket name in the ARN.');
  t.ok(!ctx.allows(doc, 's3:PutObject', obj('invoices/x.pdf')) && !ctx.allows(doc, 's3:DeleteObject', obj('invoices/x.pdf')), 'Writing and deleting are denied', 'The policy allows writing or deleting. The service only needs s3:GetObject.');
  t.ok(!ctx.allows(doc, 'sqs:SendMessage', 'arn:aws:sqs:us-east-1:1:q'), 'Other services are denied', 'The policy allows other services. Remove the wildcards from Action.');
}
