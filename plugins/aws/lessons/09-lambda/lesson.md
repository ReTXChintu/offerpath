---
id: lambda
title: Lambda handlers and triggers
order: 9
minutes: 22
interviewWeight: 3
topics: [aws, lambda, serverless, api gateway, cold start, sqs trigger, s3 events]
---

## concept
In these steps you write real Lambda handlers. The checks call your `handler` the way the Lambda runtime does: with a copy of an event (an API Gateway request, an SQS batch, an S3 notification) and a `context` object. Handlers that use AWS import the clients from `./aws.mjs`; in a real function you would create them at the top of the file with `new S3Client({})`.

## step api-handler
title: Lambda basics and an API Gateway handler
kind: code
lang: javascript
check: script
minutes: 7

### concept
**Lambda** runs your function when an event happens. No servers to manage; you pay per request and per GB-second of run time.

```js
// index.mjs
import { S3Client } from '@aws-sdk/client-s3';
const s3 = new S3Client({});              // OUTSIDE the handler: reused while the environment is warm

export const handler = async (event, context) => {
  // event: the trigger's data; context: awsRequestId, functionName, getRemainingTimeInMillis()
  return { statusCode: 200, body: JSON.stringify({ ok: true }) };
};
```

### Limits and settings

- **Timeout**: 3 seconds by default, at most **15 minutes**. Longer jobs: ECS/Fargate or Step Functions.
- **Memory**: 128 MB to 10 GB. CPU grows with memory, so more memory can be *cheaper* (it finishes sooner).
- Payload: 6 MB for a synchronous request and response. `/tmp`: 512 MB to 10 GB.
- **Concurrency**: an account limit per Region (1,000 by default); *reserved concurrency* caps one function (it protects a database).
- Config through environment variables; secrets from Secrets Manager or Parameter Store.

### Triggers

- **Synchronous**: API Gateway, an ALB, a function URL. The caller waits for the answer.
- **Asynchronous**: S3 events, SNS, EventBridge. Lambda queues the event and retries twice on error; add a failure destination.
- **Poll-based** (event source mapping): SQS, Kinesis, DynamoDB Streams. Lambda polls and sends **batches**.

### API Gateway (proxy integration)
The event has `httpMethod`, `path`, `pathParameters`, `queryStringParameters`, `headers` and `body`, which is **a string or null**. Both parameter objects are **null** when there are none. You return `{ statusCode, headers, body }`, where **body is a string**. An object body, or a thrown error, gives the client a **502 Bad Gateway**.

### interview
A Node Lambda exports an async handler that gets the event and a context. I create SDK clients outside the handler so warm invocations reuse them. Behind API Gateway the handler must return a statusCode, headers and a string body, and it should never throw, because a crash becomes a 502; I return a 400 or 500 instead. The maximum timeout is 15 minutes.

### task
Write the handler of a small users API behind API Gateway (REST, proxy integration). The checks send four events:

- `GET /users/u-7` (`pathParameters.id` is `'u-7'`) → **200**, body `{ "id": "u-7", "name": "User u-7" }`
- `POST /users` with the body `{"name":"Ravi"}` → **201**, body `{ "id": <any string>, "name": "Ravi" }`
- `POST /users` with a body that is not valid JSON → **400**, body `{ "message": "…" }`
- `DELETE /users/u-7` → **405**

Every response has `headers: { 'Content-Type': 'application/json' }` and a **string** body. Never throw: return a 400 or 500 instead.

### hints
1. A small helper that takes a status code and some data and builds the response object, with the header and the data turned into a JSON string, keeps every branch short.
2. The body arrives as a string: parse it inside its own try and catch, and answer 400 when parsing fails. randomUUID from node:crypto gives a new id.

## step sqs-batch-failures
title: SQS trigger and partial batch failures
kind: code
lang: javascript
check: script
minutes: 6

### concept
With an **SQS trigger**, Lambda polls the queue and calls your function with a **batch** of messages (up to 10, more with a batching window).

```json
{ "Records": [
  { "messageId": "m1", "receiptHandle": "…", "body": "{\"paymentId\":\"p-1\"}",
    "attributes": { "ApproximateReceiveCount": "1" }, "eventSource": "aws:sqs" }
] }
```

- If the handler **returns**, Lambda deletes **every** message of the batch.
- If it **throws**, **the whole batch** comes back after the visibility timeout, even the messages that worked. They are processed again: duplicates.
- Better: turn on `ReportBatchItemFailures` on the trigger and return only the ids that failed:
  `return { batchItemFailures: [{ itemIdentifier: 'm2' }] };`
  Only `m2` is retried; the others are deleted. After `maxReceiveCount` failures it goes to the DLQ.
- Set the queue's visibility timeout to at least **6 times** the function timeout.
- Use **maximum concurrency** on the trigger to protect a database from too many parallel functions.
- Keep the processing **idempotent**: SQS is at-least-once.

### interview
With an SQS trigger Lambda receives batches. If the handler throws, the whole batch is retried, which reprocesses the good messages. So I turn on ReportBatchItemFailures and return batchItemFailures with the ids of the records that failed; only those retry and finally go to the DLQ. I set the visibility timeout to about six times the function timeout and keep the work idempotent.

### task
Each message body is a payment like `{"paymentId":"p-1","amount":250}`. Write a handler that:

- handles each record on its own and logs `charged <paymentId> <amount>`;
- treats a record as **failed** when its body is not valid JSON or `amount` is not a positive number;
- never throws, and returns `{ batchItemFailures: [{ itemIdentifier: <messageId> }, …] }` with only the failed ones (an empty array when all succeed).

The checks send a batch of five records (two bad) and a batch of two good ones.

### hints
1. Give each record its own try and catch inside the loop, so one bad record can't stop the others.
2. In the catch, push an object with the record's messageId as itemIdentifier into a list, and return that list under the name batchItemFailures after the loop.

## step s3-trigger
title: S3 trigger to Lambda to DynamoDB
kind: code
lang: javascript
check: script
minutes: 6

### concept
S3 can send an **event notification** when an object is created or deleted, to Lambda, SQS, SNS or EventBridge. A common flow: the user uploads with a pre-signed URL → S3 event → Lambda makes a thumbnail, parses a CSV or scans for viruses → saves the result.

```json
{ "Records": [{
  "eventName": "ObjectCreated:Put",
  "s3": {
    "bucket": { "name": "uploads-bucket" },
    "object": { "key": "uploads/march+report.csv", "size": 32 }
  }
}] }
```

- **Gotcha 1:** the key is **URL-encoded**, and spaces arrive as `+`. Decode it (`+` to a space, then `decodeURIComponent`), or GetObject fails with `NoSuchKey`.
- **Gotcha 2:** never write the output under the **same prefix** that triggers the function: an endless loop. Filter on `uploads/` and write to `processed/`, or to another bucket.
- S3 to Lambda is **asynchronous**: two retries, then a failure destination. Events can come twice, so make the writes idempotent.
- For heavy or bursty work, S3 → **SQS** → Lambda adds buffering, batching and a DLQ.
- The function's role needs `s3:GetObject` on the bucket and write access to the target.

### interview
For processing after an upload I set an S3 event notification, filtered by prefix, to Lambda, or through SQS for buffering. In the handler I URL-decode the key, since spaces arrive as plus signs, read the object, and write the result to another prefix or a table so I never trigger myself in a loop. The writes are idempotent because events can come more than once.

### task
The bucket `op-lambda-uploads` holds `uploads/march report.csv` (with a space). The table `op-lambda-files` has the partition key `key`.

Write a handler that, for each record:

1. reads the bucket name and the **decoded** key from the event;
2. gets the object with `s3` and counts its **data rows** (lines minus the header, no empty lines);
3. writes `{ key, bucket, rows, processedAt: new Date().toISOString() }` to the table with `doc`.

Return `{ processed: <number of records> }`.

### hints
1. Replace every plus sign in the key with a space first, and only then decode the rest of the URL encoding.
2. Read the body as a string, split it into lines, drop the empty ones, and subtract the header line. PutCommand with the table name and the item saves the result.

## step cold-start
title: Cold starts and warm environments
kind: predict
minutes: 3
answer: 0

### concept
- **Cold start**: for the first request, or after scaling out or a long idle time, AWS creates a new environment, downloads your code, starts Node and runs your **top-level code** (the init phase), then the handler. It adds about 100 ms to over a second.
- **Warm**: the next requests reuse the same environment. Top-level variables (SDK clients, database connections, caches) **survive** between invocations.
- One environment handles **one request at a time**; more parallel traffic means more environments, each with its own cold start.
- Fewer cold starts: a small bundle (esbuild, only the SDK clients you need), lazy imports of rare modules, more memory (more CPU), **Provisioned Concurrency** for latency-critical APIs, and SnapStart where it is available.

### interview
A cold start happens when Lambda creates a new environment and runs my init code before the handler; warm invocations reuse it, so I create clients and connections outside the handler. To cut cold starts I keep the bundle small, import rarely used modules lazily, and use provisioned concurrency for latency-critical endpoints.

### task
```js
let count = 0;
const startedAt = Date.now();

export const handler = async () => {
  count++;
  return { count, startedAt };
};
```

The function is idle, then gets three requests **one after another** (each waits for the one before). What do the three answers show?

### choices
1. count is 1, 2, 3 with the same startedAt: one environment ran the init once and stayed warm
2. count is 1, 1, 1: every request starts a new environment
3. count is 1, 2, 3 with three different startedAt values
4. count is 0, 1, 2: the init runs after the first request

### why
The first request is a cold start: the top-level code runs once (count 0, startedAt set), then the handler adds 1. The next sequential requests reuse that warm environment, so the module variables survive and count keeps growing. Parallel requests would get other environments with their own count, so never keep important state in memory: use DynamoDB, Redis or a database.
