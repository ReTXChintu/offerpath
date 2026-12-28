The orders API must **only send messages** to the queue `op-iam-orders` (Region `us-east-1`, account `123456789012`). Nothing else.

1. Change the policy so it allows **only** `sqs:SendMessage` on that one queue.
2. Create it in IAM with `CreatePolicyCommand`, named `op-iam-orders-producer`.
3. Return the policy object.

The check tests it: sending to `op-iam-orders` must be allowed; reading or deleting messages, purging and sending to another queue must be denied.
