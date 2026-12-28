The queue `op-sqs-images` holds four resize jobs like `{ "imageId": "i-1", "width": 300 }`. One of them has `"width": 0`, which the resizer can't do.

1. Drain the queue (`MaxNumberOfMessages: 10`, `WaitTimeSeconds: 1`, `VisibilityTimeout: 30`).
2. For each job: if `width` is a positive number, log `resized <imageId>` and **delete** the message. If not, log `failed <imageId>` and **don't delete** it, so it comes back later (and, with a DLQ, ends up there).
3. Return `{ resized, failed }` (counts).
