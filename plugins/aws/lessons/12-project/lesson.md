---
id: project
title: "Mini project: an order and payments backend"
order: 12
minutes: 26
interviewWeight: 3
project: true
topics: [aws, sqs, dynamodb, s3, lambda, idempotency, pre-signed urls, project]
---

## concept
You build three pieces of a small shop's backend, the way interview coding rounds on AWS ask for them: a payment worker that never charges twice, a file upload API that never touches the bytes, and the Lambda behind `POST /orders` that is safe for mobile retries. Each one uses several services together. Say your design out loud as you go, as you would in a live interview.

## step idempotent-consumer
title: A payment worker that never charges twice
kind: code
lang: javascript
check: script
minutes: 8

### concept
"Our payment worker reads from SQS. Sometimes customers are charged twice. Why, and how do you fix it?"

**Why:** a standard queue delivers at least once. And if the worker charges the card and then crashes before `DeleteMessage`, the message comes back and is charged again. Producers retry and send duplicates too.

**Fix:** make the consumer idempotent. Before the side effect, **claim** the business id with a conditional write:

```js
await doc.send(new PutCommand({
  TableName: 'processed-payments',
  Item: { paymentId, processedAt: new Date().toISOString() },
  ConditionExpression: 'attribute_not_exists(paymentId)',
}));
// it worked → the first time: do the work
// ConditionalCheckFailedException → already done: skip it, but still delete the message
```

Real systems also keep a status (`IN_PROGRESS` → `DONE`) so a crash in the middle can be retried safely, pass the payment provider's own idempotency key, and expire old ids with TTL.

### interview
Duplicates come from at-least-once delivery and from crashes between the side effect and the delete. I make the consumer idempotent with a conditional put on the payment id, attribute_not_exists, before charging. A duplicate fails the condition, so I skip it and still delete the message. I also pass an idempotency key to the payment provider.

### task
The queue `op-project-payments` holds five messages: `p-1, p-2, p-1, p-3, p-2` (two duplicates). The table `op-project-processed` has the partition key `paymentId`.

1. Drain the queue (`MaxNumberOfMessages: 10`, `WaitTimeSeconds: 1`).
2. For each message, claim the payment id with a conditional `PutCommand`. If it worked, "charge": log `charged <paymentId> <amount>`. On `ConditionalCheckFailedException`, log `duplicate <paymentId>`.
3. Delete every message, the duplicates too.
4. Return `{ charged, duplicates }` (counts).

### hints
1. Put the charge line after the conditional put, inside the same try, so it only runs when the claim worked.
2. In the catch, count a duplicate only for the conditional check error and throw any other error again, so a real failure keeps its message for a retry. The delete comes after the try and catch, for both cases.

## step upload-api
title: A file upload API with pre-signed URLs
kind: code
lang: javascript
check: script
minutes: 9

### concept
"Design and code the backend of avatar uploads for our React app."

```
1. POST /uploads { fileName, contentType } → API: check the user, build the key and a fileId,
                                              save { fileId, status: PENDING }, return a pre-signed PUT URL
2. The browser PUTs the file to S3 with the URL
3. POST /uploads/:fileId/complete          → API: HeadObject (is it there? its size? its type?),
                                              set the status to UPLOADED (or an S3 event does it)
```

Points to say: the server builds the key (no path tricks from the client), a short expiry, an allow-list of content types, a size check on completion (or a pre-signed POST with a size limit), and a lifecycle rule that deletes old PENDING junk.

`status` and `size` are DynamoDB **reserved words**: in an update expression they need placeholders in `ExpressionAttributeNames`.

### interview
The API never touches the bytes. It authenticates the user, creates a server-side key and a PENDING record, and returns a short-lived pre-signed URL; the browser uploads straight to S3. On completion the API checks the object with HeadObject and marks it UPLOADED with its size, or an S3 event does that in the background.

### task
The bucket `op-project-files` and the table `op-project-uploads` (key `fileId`) exist.

1. `createUpload(userId, fileName, contentType)`: refuse types other than `image/png`, `image/jpeg` and `image/webp` (throw an error); `fileId = randomUUID()`; the key is `avatars/<userId>/<fileId>-<fileName>`; save `{ fileId, userId, key, contentType, status: 'PENDING' }`; return `{ fileId, url }` with a pre-signed PUT URL (300 seconds, with the content type).
2. `completeUpload(fileId)`: read the item, `HeadObject` its key, and set `status: 'UPLOADED'` and `size` (the `ContentLength`). If the object is missing, throw `new Error('not uploaded')`.
3. `main()` already does the flow: create, upload with `fetch`, complete. It returns the `fileId`.

### hints
1. In createUpload, check the content type against a short list before anything else, then save the PENDING item with PutCommand and sign a PutObject command for the new key with the content type.
2. In completeUpload, GetCommand gives the item with its key; a HeadObject call that fails means the file is missing. The update sets two reserved words, so give both a placeholder name starting with a hash sign.

## step order-api
title: The Lambda behind POST /orders
kind: code
lang: javascript
check: script
minutes: 9

### concept
"Write the Lambda behind `POST /orders`. Mobile clients retry on bad networks, so the same order may arrive twice. After saving, the fulfilment service must be told."

- The client sends an `Idempotency-Key` header (a UUID it made). Use it as the order id.
- Save with `attribute_not_exists(orderId)`. If the condition fails, it is a retry: answer **200** with the existing order, and do **not** queue the job again.
- A new order: send a job to SQS and answer **201**.
- Bad input → **400**. An unexpected error → **500** (logged), never a crash.

Extra credit to mention: "save to the database, then send to SQS" is two writes. If the send fails, there is an order without a job. Fixes: the **outbox pattern**, or **DynamoDB Streams** → Lambda → SQS or EventBridge, so the event comes from the committed write.

### interview
The handler validates the input, uses the client's idempotency key as the order id with a conditional put, and only for a new order sends the fulfilment message; a retry gets 200 with the same order. Because the database write and the send are not atomic, in production I'd publish from DynamoDB Streams or use an outbox table.

### task
The table `op-project-orders` (key `orderId`) and the queue `op-project-fulfilment` exist. Write the handler. The checks send:

1. key `k-1`, body `{"items":[{"sku":"A1","qty":2}]}` → **201** `{ orderId: 'k-1', status: 'NEW' }`
2. the same request again (a retry) → **200** `{ orderId: 'k-1', status: 'NEW' }`, and no new SQS message
3. key `k-2`, body `{"items":[]}` → **400**
4. no `Idempotency-Key` header → **400**
5. key `k-3` with the body `not json` → **400**

The headers arrive in lowercase here: `event.headers['idempotency-key']`.

### hints
1. Work in this order: the header check, parsing the body in its own try, checking that items is a non-empty list, the conditional put, and only then the SQS send and the 201.
2. When the put's condition fails, read the existing order with GetCommand and answer 200 without sending anything. Wrap the whole handler in an outer try that logs and answers 500.
