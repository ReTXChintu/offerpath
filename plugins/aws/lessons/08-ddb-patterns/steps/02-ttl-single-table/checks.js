import { DescribeTimeToLiveCommand } from '@aws-sdk/client-dynamodb';

const T = 'op-ddb-patterns-app';

export async function setup(ctx) {
  await ctx.createTable(T, 'pk', 'sk');
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const ttl = (await ctx.safe(() => ctx.aws.ddb.send(new DescribeTimeToLiveCommand({ TableName: T }))))?.TimeToLiveDescription;
  t.ok(ttl?.AttributeName === 'expiresAt' && /ENABL/.test(ttl?.TimeToLiveStatus ?? ''), 'TTL is on for expiresAt', `Turn on TTL for expiresAt with UpdateTimeToLiveCommand. Now: ${ctx.show(ttl)}.`);
  const s = await ctx.getItem(T, { pk: 'USER#42', sk: 'SESSION#abc' });
  if (!t.ok(s, 'The session item is there', 'There is no item USER#42 / SESSION#abc.')) return;
  const now = Math.floor(Date.now() / 1000);
  t.ok(typeof s.expiresAt === 'number' && s.expiresAt > now + 3000 && s.expiresAt < now + 4000, 'expiresAt is about 1 hour ahead, in seconds', `expiresAt must be epoch seconds, about ${now + 3600}; got ${ctx.show(s.expiresAt)}. Milliseconds are 1000 times too big.`);
  const p = await ctx.getItem(T, { pk: 'USER#42', sk: 'PROFILE' });
  t.ok(p?.name === 'Asha' && p.expiresAt === undefined, 'The profile item is there, without a TTL', 'Put { pk: USER#42, sk: PROFILE, name: Asha }, without expiresAt.');
  const r = Array.isArray(run.value) ? run.value : [];
  t.ok(r.length === 1 && r[0]?.sk === 'SESSION#abc', 'The query returns only the session', `Return the query's Items: only the sessions. Got ${ctx.show(run.value)}.`);
  t.ok(ctx.used('QueryCommand') > 0 && ctx.used('ScanCommand') === 0, 'You used a Query', 'Use QueryCommand with the partition key and begins_with on the sort key.');
}
