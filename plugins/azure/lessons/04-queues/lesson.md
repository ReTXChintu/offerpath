---
id: queues
title: "Queue Storage: visible, hidden, gone"
order: 4
minutes: 15
interviewWeight: 3
topics: [azure queue storage, visibility timeout, poison message, idempotency]
---

## step worker
title: A worker that loses nothing
kind: code
lang: javascript
check: script
minutes: 8

### concept
**Queue Storage** is the simple queue inside a storage account. It works like SQS:

1. `receiveMessages` gives you up to **32** messages and **hides** them for the **visibility timeout** (30 seconds unless you say otherwise). They are still in the queue.
2. You do the work.
3. `deleteMessage(messageId, popReceipt)` removes the message. If you don't, it becomes visible again and somebody else gets it.

So a crash loses nothing, and a message can come **twice**: delivery is *at least once*, and the work must be idempotent. The queue promises no order.

What it does **not** have, unlike SQS: a dead-letter queue. A message that can never succeed (a **poison message**) would come back for ever. Every message counts its deliveries in `dequeueCount`, and your worker moves it away after a few. The queue trigger of Azure Functions does exactly this for you: after 5 tries it moves the message to `<queue>-poison`.

A message is text of up to 64 KB. Put big things in a blob and send its name.

### interview
Receiving only hides a message for the visibility timeout; I delete it after the work succeeded, so a crash means a second delivery, not a lost message, and the handler has to be idempotent. Queue Storage has no dead-letter queue of its own, so I look at the dequeue count and move a message to a poison queue after five tries, with an alert on that queue.

### task
Write `processBatch(queue, poison, handle)`. `queue` and `poison` are `QueueClient`s, and each message is JSON text.

- Take up to **16** messages and hide them for **60** seconds.
- Call `await handle(job)` with the parsed JSON for each. When it works, delete the message.
- When it fails, leave the message in the queue: it comes back by itself. But when it was the message's **5th** delivery or a later one, put its text into `poison` and then delete it.
- A message that is not valid JSON counts as failed. One bad message must not stop the others.
- Return `{ done, failed, poisoned }`, three numbers. A poisoned message doesn't count as failed.

### hints
1. The receive call takes both numbers in its options and answers with a list in receivedMessageItems. Each item has messageText, messageId, popReceipt and dequeueCount.
2. Put the try and catch inside the loop, around parsing and handling. What happens in the catch depends on the dequeue count.
3. The order for a poison message matters: what is lost if the process dies between the two calls, one way round and the other?

## step long-job
title: The job is longer than the timeout
kind: code
lang: javascript
check: script
minutes: 7

### concept
Converting a video takes between one and twenty minutes. How long do you hide the message?

- **Too short**: it shows up again while you are still working, and a second worker starts the same job.
- **Too long**: after a crash, nobody touches it for twenty minutes.

The way out is a short timeout that you **renew** while you work, a heartbeat: `updateMessage` sets a new visibility timeout, counted from now. If the worker dies, the heartbeat stops and the message is back within seconds.

One detail bites everybody once: each `updateMessage` gives you a **new pop receipt**, and the old one is worthless. Delete with the old one, and Azure refuses (`PopReceiptMismatch`): the job was done, and the message comes back.

When the text argument of `updateMessage` is left out, the text stays as it is.

### interview
For long jobs I keep the visibility timeout short and extend it while the work runs, at about half of the timeout. So a dead worker frees the message in seconds, and a slow one doesn't get a competitor. The pop receipt changes with every update, so the delete has to use the latest one. In Service Bus the same idea is lock renewal, and the SDK does it for me.

### task
Write `runLongJob(queue, message, work, visibilitySeconds)`. `message` was just received and is hidden for `visibilitySeconds`.

- Run `await work(message.messageText)`. While it runs, renew the message every **half** of that time, so that nobody else can see it.
- When the work succeeds, delete the message.
- When it fails, reject with its error, don't delete the message, and stop renewing. No timer may be left behind.

### hints
1. An interval is the natural heartbeat. It must be cleared in every case, so think of the block that runs after success and after failure.
2. Keep the pop receipt in a variable that every renewal replaces with the one in its answer.
3. A renewal can be on its way at the moment the work ends. If you delete right then, you use an old receipt. Remember the promise of the last renewal and wait for it first.
