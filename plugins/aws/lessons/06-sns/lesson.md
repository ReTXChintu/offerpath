---
id: sns
title: SNS fan-out and filtering
order: 6
minutes: 14
interviewWeight: 2
topics: [aws, sns, pub/sub, fan-out, eventbridge, event-driven architecture]
---

## step fan-out
title: Topics and fan-out to SQS
kind: code
lang: javascript
check: script
minutes: 7

### concept
**SNS** (Simple Notification Service) is **pub/sub**. A publisher sends one message to a **topic**; SNS pushes a copy to **every subscriber**: SQS queues, Lambda functions, HTTP endpoints, email, SMS, mobile push.

- **SQS**: consumers **pull**; each message is handled by **one** consumer; messages wait up to 14 days.
- **SNS**: **pushes** to many subscribers at once; it stores nothing. If a subscriber is down, SNS retries for a while, then drops the message (or sends it to a DLQ).

### The fan-out pattern

```
                          ┌──▶ SQS email queue ──▶ email worker
OrderService ─▶ SNS topic ├──▶ SQS inventory queue ──▶ stock worker
  "order placed"          └──▶ SQS analytics queue ──▶ analytics worker
```

Each service gets its **own queue**: it can be slow, down or retrying without hurting the others. A new consumer is one new subscription; the publisher doesn't change.

```js
const { TopicArn } = await sns.send(new CreateTopicCommand({ Name: 'order-placed' }));
await sns.send(new SubscribeCommand({
  TopicArn, Protocol: 'sqs', Endpoint: queueArn,          // the queue's ARN
  Attributes: { RawMessageDelivery: 'true' },              // the body is your message, no envelope
}));
await sns.send(new PublishCommand({ TopicArn, Message: JSON.stringify(order) }));
```

- Without `RawMessageDelivery`, the SQS body is an SNS **envelope**: `{ Type, MessageId, TopicArn, Message: "<your JSON as a string>", … }`, and you must parse twice.
- In real AWS the queue needs a **queue policy** that allows `sns.amazonaws.com` to `sqs:SendMessage`, with the condition `aws:SourceArn` = the topic's ARN. (The emulator doesn't check it; the solution sets it anyway.)
- **EventBridge** is the bigger sibling: an event bus with content-based rules, events from AWS services and SaaS tools, schedules, and archive and replay.

### interview
SNS is push-based pub/sub and SQS is a pull-based queue. For fan-out I publish once to an SNS topic and subscribe one SQS queue per consuming service, so each service scales, retries and fails on its own, with its own DLQ. I turn on raw message delivery and add a queue policy that lets only that topic send. For richer routing I would use EventBridge.

### task
The queues `op-sns-email` and `op-sns-inventory` exist.

1. Create the topic `op-sns-order-placed`.
2. For each queue: get its ARN, set a queue policy that lets the topic send *(good practice)*, and subscribe it with `Protocol: 'sqs'` and `RawMessageDelivery: 'true'`.
3. Publish one message: `JSON.stringify({ orderId: 'o-100', total: 499 })`.
4. Return the topic's ARN.

### hints
1. A subscription's Endpoint for the sqs protocol is the queue's ARN, not its URL; GetQueueAttributes with QueueArn gives it to you.
2. Subscription attribute values are strings, so raw delivery is the text true. Publish only after both subscriptions exist, or the queues miss the message.

## step filter-policy
title: Filter policies: only the messages a queue needs
kind: code
lang: javascript
check: script
minutes: 6

### concept
One notification service, many channels: the SMS worker should get only SMS events, and the audit service everything. Use one topic, and a **filter policy** on the SMS subscription. By default SNS matches the policy against the **message attributes**; with `FilterPolicyScope: 'MessageBody'` it looks at the JSON body instead.

```js
await sns.send(new SubscribeCommand({
  TopicArn, Protocol: 'sqs', Endpoint: smsQueueArn,
  Attributes: { RawMessageDelivery: 'true', FilterPolicy: JSON.stringify({ channel: ['sms'] }) },
}));

await sns.send(new PublishCommand({
  TopicArn,
  Message: JSON.stringify(payload),
  MessageAttributes: { channel: { DataType: 'String', StringValue: 'sms' } },
}));
```

A filter policy can also match prefixes (`[{ "prefix": "order-" }]`), numbers (`[{ "numeric": [">", 100] }]`) and "anything but" (`[{ "anything-but": "test" }]`). Filtering in SNS means a worker never pays to receive and throw away messages it doesn't need.

### interview
I publish all notification events to one topic with a channel message attribute. Each worker subscribes its own SQS queue; the SMS queue has a filter policy on channel equal to sms, and the audit queue has no filter, so it gets everything. Publishers don't need to know about consumers.

### task
The queues `op-sns-sms` and `op-sns-audit` exist, and the starter creates the topic `op-sns-notifications`.

1. Subscribe `op-sns-sms` with the filter policy `{ channel: ['sms'] }`, and `op-sns-audit` with no filter (both with raw delivery).
2. Publish three events with a `channel` message attribute: `email`, `sms`, `push`. Body: `JSON.stringify({ channel, to: 'user-1' })`.

Expected: the SMS queue gets 1 message, the audit queue 3.

### hints
1. The filter policy is one more subscription attribute, written as a JSON string, next to raw delivery.
2. By default the filter looks at the message attributes, not the body: each publish needs a channel attribute with the String data type and the channel as its string value.
