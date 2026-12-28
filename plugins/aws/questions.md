# AWS interview questions

Short model answers for a full-stack Node developer. Say them in your own words.

### 1. What is the difference between an IAM user and an IAM role?
A user is a long-term identity with a password or access keys. A role has no long-term keys: someone or something assumes it and gets temporary credentials from STS. Apps on AWS (Lambda, ECS tasks, EC2) and CI pipelines should always use roles, never a user's keys, and people should sign in through SSO.

### 2. What does least privilege mean? Give an example.
Each identity gets only the permissions it needs. A thumbnail Lambda gets `s3:GetObject` on `arn:aws:s3:::photos/originals/*` and `s3:PutObject` on `photos/thumbs/*`, not `s3:*` on `*`. One role per service, so a bug or a leak in one service can do little damage.

### 3. How does IAM decide whether a call is allowed?
Everything is denied by default. IAM looks at every policy that applies (identity policies, resource policies, permission boundaries, SCPs): if any matching statement is an explicit Deny, the call is denied; otherwise, if some statement allows it, it is allowed. An explicit Deny always wins, which is how guard rails are built.

### 4. How does the AWS SDK for JavaScript find credentials?
Through the default credential provider chain: environment variables, then the shared config and credentials files (SSO or a profile), then a web identity token, then the ECS container credentials endpoint, then EC2 instance metadata. On AWS you write `new S3Client({})` with no keys and the role's temporary credentials are used. Never hardcode or commit keys; and remember that environment variables win over the role.

### 5. What is an S3 pre-signed URL and when do you use it?
A URL signed with the server's credentials that allows one action on one object (a GET or a PUT) for a short time. The backend makes it with `getSignedUrl`, and the browser uploads or downloads straight from S3. Big files never pass through the API, and the bucket stays private. For size limits I use a pre-signed POST.

### 6. Is S3 strongly consistent?
Yes. Since December 2020 S3 gives strong read-after-write consistency for PUTs, DELETEs and LISTs of objects: after a successful write, the next read sees it. It also stores objects across at least three AZs, with eleven nines of durability.

### 7. How would you host a React single-page app on AWS?
Build it, upload the files to a private S3 bucket, and put CloudFront in front with Origin Access Control. Hashed assets get a long, immutable Cache-Control; `index.html` gets no-cache, and each deploy invalidates it. 403 and 404 errors map to `/index.html` with status 200 so client-side routes work, and the custom domain uses an ACM certificate in us-east-1.

### 8. SQS standard queue vs FIFO queue?
A standard queue has nearly unlimited throughput, at-least-once delivery and best-effort order. A FIFO queue keeps strict order per message group and drops duplicates within five minutes, with lower throughput; its name ends in `.fifo`. I use FIFO when order matters, like the events of one account, and make consumers idempotent either way.

### 9. What is the SQS visibility timeout?
When a consumer receives a message, SQS hides it from other consumers for the visibility timeout (30 seconds by default). If the consumer deletes it in time it's gone; if it crashes or is too slow, the message becomes visible and is retried. I set it above the processing time, about six times the function timeout for Lambda, or extend it with `ChangeMessageVisibility`.

### 10. What is a dead-letter queue?
A normal queue that collects messages that failed too often. A redrive policy on the main queue (`deadLetterTargetArn`, `maxReceiveCount`) moves a poison message there, so it stops blocking the worker. I alarm on the DLQ's depth, look at the messages, fix the bug and redrive them back to the source queue.

### 11. What is an idempotent consumer, and why do you need one?
A consumer that has the same effect whether it handles a message once or twice. SQS, SNS, EventBridge and Lambda retries are at-least-once, so duplicates happen. I claim the business id with a conditional write, like a DynamoDB put with `attribute_not_exists`, or a unique constraint in Postgres; if the claim fails, the work was already done, so I skip it and delete the message.

### 12. SNS vs SQS vs EventBridge?
SQS is a queue: consumers pull messages, and each message is handled once; it buffers work and retries. SNS is pub/sub: one message is pushed to many subscribers, which gives fan-out. EventBridge is an event bus with content-based routing rules, AWS and SaaS events, schedules, and archive and replay. A common pattern is SNS or EventBridge in front of one SQS queue per consuming service.

### 13. How do you choose a DynamoDB partition key? What is a hot partition?
I pick a key with many distinct values that spreads traffic evenly and matches how I read the data, like `userId` or `orderId`, and add a sort key for ranges. A hot partition happens when one key value gets most of the traffic, like a key on `status` or today's date, and requests get throttled. Fixes: a better key, or write sharding with a suffix.

### 14. DynamoDB Query vs Scan?
A Query reads only the items of one partition key value, optionally a sort key range: fast and cheap. A Scan reads the whole table and filters after reading, so you pay for every item read, and a FilterExpression doesn't lower the cost. In production I Query, adding a GSI when needed, and keep Scans for small tables or one-off exports.

### 15. GSI vs LSI?
A global secondary index has its own partition and sort key, can be added any time, has its own capacity, and is eventually consistent. A local secondary index keeps the table's partition key with another sort key, must be created with the table, and allows strongly consistent reads. GSIs are far more common.

### 16. How do you prevent lost updates in DynamoDB?
With conditional writes. For optimistic locking every item has a version: the update has the condition `version = :expected` and increments the version, and a `ConditionalCheckFailedException` means someone else wrote first, so I retry with fresh data or return 409. For stock I use `SET stock = stock - :n` with the condition `stock >= :n`, one atomic step with no read first.

### 17. What is a Lambda cold start and how do you reduce it?
When Lambda has no warm environment it creates one: downloads the code, starts Node and runs the init code before the handler, which adds from about 100 ms to over a second. I keep the bundle small, create clients outside the handler so warm calls reuse them, lazy-load rare modules, give the function more memory, and use provisioned concurrency for latency-critical APIs.

### 18. When would you choose Lambda, and when ECS Fargate?
Lambda for spiky or low traffic, event-driven work and short requests: it scales per request and costs nothing when idle, but has cold starts and a 15-minute limit. ECS Fargate for steady traffic, long-running work, WebSockets and big frameworks like NestJS: no cold starts and predictable cost. EC2 only when I need full control of the machine.

### 19. A Lambda behind an SQS trigger keeps reprocessing good messages. Why?
The handler throws when one record fails, so the whole batch returns to the queue and every message is handled again. I turn on `ReportBatchItemFailures`, catch errors per record, and return `batchItemFailures` with only the failed message ids; those retry and end up in the DLQ.

### 20. Lambda talks to RDS PostgreSQL and the database says "too many connections". Why, and how do you fix it?
Every Lambda environment opens its own connection, and under load hundreds run at once. I put RDS Proxy in between to pool connections, create the client outside the handler so warm calls reuse it, and cap the function's reserved concurrency. If the access pattern is simple, DynamoDB avoids the problem.

### 21. How do you store secrets such as a database password on AWS?
In Secrets Manager, with automatic rotation where possible; plain config goes in SSM Parameter Store. The app reads them at startup with a role that may read only those secrets, or ECS injects them as environment variables. They never go in code, git or the Docker image, and they are never logged.

### 22. How would you deploy a NestJS API on AWS, and keep it highly available?
Build a Docker image in CI, push it to ECR, and run it as an ECS Fargate service behind an ALB, with tasks in private subnets in two AZs and auto scaling. The database is RDS PostgreSQL Multi-AZ, secrets come from Secrets Manager, and logs and alarms go to CloudWatch. GitHub Actions assumes a role through OIDC and does a rolling deploy, and health checks replace sick tasks.

### 23. An API is slow in production. How do you find the problem?
I look at CloudWatch metrics first: p95 and p99 latency, error rates, CPU and memory, database metrics and queue age. Then I follow slow requests with X-Ray or OpenTelemetry traces to see which call takes the time, and search the structured logs with Logs Insights by request id. Typical fixes are a missing index, N+1 queries, a cache, or moving slow work to a queue.

### 24. Security groups vs network ACLs?
A security group is a stateful firewall on a resource's network interface, with allow rules only, and it can reference other security groups, like "the database allows 5432 from the app's group". A network ACL is a stateless filter on a subnet with numbered allow and deny rules, so the reply traffic must be allowed too. Security groups are the main tool; NACLs are an extra layer.

### 25. How would you reduce an AWS bill?
Find the big items with Cost Explorer and tags, then right-size instances and tasks, turn off idle dev environments, use Savings Plans for the steady base and Spot for workers. Add S3 lifecycle rules, log retention, and gateway endpoints for S3 and DynamoDB to cut NAT data costs, and set AWS Budgets alerts.
