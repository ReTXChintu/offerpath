import { ListBucketsCommand } from '@aws-sdk/client-s3';

export async function setup(ctx) {
  await ctx.createBucket(`${ctx.prefix}photos`);
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const r = run.value ?? {};
  t.equal(r.account, ctx.account, `account is ${ctx.account}`, `Expected account "${ctx.account}", got ${ctx.show(r.account)}. It is the Account field of GetCallerIdentity.`);
  t.ok(typeof r.arn === 'string' && r.arn.startsWith('arn:aws:'), 'arn looks like an ARN', `Expected an ARN like "arn:aws:...", got ${ctx.show(r.arn)}. It is the Arn field of GetCallerIdentity.`);
  t.ok(ctx.used('GetCallerIdentityCommand') > 0, 'You asked STS who you are', 'Send a GetCallerIdentityCommand with the sts client.');
  const { Buckets = [] } = await ctx.aws.s3.send(new ListBucketsCommand({}));
  t.equal(r.bucketCount, Buckets.length, `bucketCount is ${Buckets.length}`, `Expected bucketCount ${Buckets.length}, got ${ctx.show(r.bucketCount)}. Count the Buckets of ListBuckets.`);
}
