import { ListTopicsCommand, ListSubscriptionsByTopicCommand } from '@aws-sdk/client-sns';

const TOPIC = 'op-sns-order-placed';
const QUEUES = ['op-sns-email', 'op-sns-inventory'];

export async function setup(ctx) {
  for (const q of QUEUES) await ctx.createQueue(q);
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const { Topics = [] } = await ctx.aws.sns.send(new ListTopicsCommand({}));
  const topic = Topics.find((x) => x.TopicArn.endsWith(':' + TOPIC));
  if (!t.ok(topic, `The topic ${TOPIC} exists`, `There is no topic ${TOPIC}. Create it with CreateTopicCommand.`)) return;
  const { Subscriptions = [] } = await ctx.aws.sns.send(new ListSubscriptionsByTopicCommand({ TopicArn: topic.TopicArn }));
  for (const q of QUEUES) {
    const a = await ctx.queueAttrs(q);
    t.ok(Subscriptions.some((s) => s.Protocol === 'sqs' && s.Endpoint === a?.QueueArn), `${q} is subscribed`, `${q} is not subscribed. Use Protocol 'sqs' and the queue's ARN as the Endpoint.`);
    const msgs = (await ctx.peek(q)) ?? [];
    const raw = msgs.map((m) => ctx.parseJson(m.Body));
    const got = raw.map((b) => (b?.Type === 'Notification' ? ctx.parseJson(b.Message) : b));
    t.ok(got.some((b) => b?.orderId === 'o-100'), `${q} received order o-100`, `${q} did not get the order. Publish after subscribing.`);
    if (raw.length) t.ok(raw[0]?.Type !== 'Notification', `${q} gets the raw message (no SNS envelope)`, `${q} got the SNS envelope. Set RawMessageDelivery to 'true' on the subscription.`);
  }
  t.equal(run.value, topic.TopicArn, 'It returns the topic’s ARN', `Return the TopicArn that CreateTopic gave back. Got ${ctx.show(run.value)}.`);
}
