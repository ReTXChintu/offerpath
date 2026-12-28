export async function setup(ctx) {
  await ctx.createQueue('op-sns-sms');
  await ctx.createQueue('op-sns-audit');
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const audit = await ctx.bodies('op-sns-audit');
  const sms = await ctx.bodies('op-sns-sms');
  t.equal(audit.length, 3, 'The audit queue got all 3 events', `Expected 3 messages in op-sns-audit, found ${audit.length}. Subscribe it without a filter, before publishing.`);
  t.ok(sms.length === 1 && sms[0]?.channel === 'sms', 'The SMS queue got only the sms event', `op-sns-sms should hold only the sms event, but it holds ${ctx.show(sms.map((b) => b?.channel))}. Add the filter policy and the channel message attribute.`);
  const publishes = ctx.calls().filter((c) => c.command === 'PublishCommand');
  t.ok(publishes.length === 3 && publishes.every((p) => p.input.MessageAttributes?.channel?.StringValue), 'Every event has a channel message attribute', 'Give each publish a channel attribute in MessageAttributes (DataType String).');
}
