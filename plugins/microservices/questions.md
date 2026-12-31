# Microservices and messaging interview questions

Short model answers. Say them in your own words, and link them to something you have built: here, or at work. If you have only practised a tool in this lab, say so. The scenario questions have no single right answer: the interviewer wants to hear how you find the cause, how you limit the damage, and what you change so that it doesn't happen again.

## Boundaries and calls

### 1. Microservices or a monolith: how do you decide?
I start with a modular monolith: one deploy, clear module borders, each module with its own tables. I split a part out when I can name the reason: a team that has to deploy alone, a part that scales differently, or one that must fail or be secured separately. Each split costs timeouts, eventual consistency, tracing and more operations. For one small team that is rarely worth it.

### 2. How do you find a good service boundary?
Along business capabilities such as orders, payments and inventory, not technical layers. A service owns its data and can do its main job when others are down. The signs of a wrong border are two services that always change and deploy together, a lot of calls between them for one request, or a shared table.

### 3. Why should two services not share a database?
Because the tables become a hidden contract. A renamed column in one service breaks the other, nobody can change the schema alone, and a slow query of one slows both. Others use the API or the events. For reports I copy the data into a read model or a warehouse.

### 4. How do you choose a timeout?
From numbers: a little above the p99 of the dependency, and below the timeout of my own caller, so that I can still answer. I cancel the request, not only ignore it. And after a timeout I don't know whether the work was done, so a write must be idempotent before I retry it.

### 5. When is a retry a bad idea?
When the error is permanent (a 400 or 404), when the operation isn't idempotent, when the user has already left, and when the service is overloaded. Retries multiply across layers: three layers with three attempts each make 27 calls. I retry in one layer, with exponential backoff, jitter, a few attempts and a deadline.

### 6. Circuit breaker, bulkhead, timeout: what does each one do?
The timeout limits how long one call waits. The bulkhead limits how many calls to one dependency run at the same time, so it can't use up my whole service. The circuit breaker stops calling a dependency that keeps failing, and tries again with one call after a cool-down. They work together, and each needs an answer for the user when it says no.

### 7. Scenario: the recommendations service gets slow, and suddenly checkout is down too. What happened, and what do you change?
Checkout waits for recommendations, without a timeout or with a long one. Requests pile up until memory, sockets or connections are used up, and then checkout can't answer even those that don't need recommendations: a cascading failure. Right now I switch the recommendations off with a feature flag, or roll back. Then I add a short timeout, a bulkhead and a circuit breaker, treat recommendations as optional with an empty list as the fallback, and write a test that makes the service slow.

### 8. Scenario: a service comes back after a short outage and goes down again at once, several times. Why?
Everybody retries at the same moment, plus the users pressing reload: a retry storm. The service gets several times its normal load exactly when its caches are cold. I'd let traffic in slowly, limit it at the gateway, and have clients back off with jitter. For later: retries in one layer only, circuit breakers in the callers, and load shedding in the service, so it refuses what it can't handle instead of dying.

## Delivery and idempotency

### 9. What do at-most-once, at-least-once and exactly-once mean?
At most once: acknowledge first, then work; a crash loses the message. At least once: work first, then acknowledge; a crash repeats it. Exactly-once delivery over a network isn't possible in general. What I build is at-least-once delivery with an idempotent consumer, so the effect happens once. Kafka's exactly-once covers reading from and writing to Kafka topics with transactions, not my database or an email.

### 10. How do you make a consumer idempotent?
Either the operation is idempotent by nature, such as "set the status to paid", or I store the message id in an inbox table in the same transaction as the change. If the id is already there, I skip the change and still acknowledge. For an effect outside my database I pass on an idempotency key.

### 11. Scenario: after a deploy, some orders were charged twice. What happened, and how do you fix it?
The old instances were stopped between charging and acknowledging, so the messages were delivered again and the new instances charged a second time. Deploys only make it visible; any crash can do it. First I stop the damage: pause the consumer, find the double charges by order id at the payment provider, and refund them. The fix is an idempotency key made from the order id, saved before the charge and sent to the provider, plus an inbox for the message. I also add a graceful shutdown: stop taking messages, finish the current ones, then exit. And I add a reconciliation job that compares orders with charges every day.

### 12. What is the dual write problem, and how does the outbox solve it?
Saving to the database and publishing to a broker are two writes without a common transaction. A crash in between loses the event, or announces something that was never saved. With an outbox I insert the event into a table in the same transaction, and a relay publishes it and marks it as sent after the broker confirmed it. The relay may send an event twice, so consumers must be idempotent. Debezium can be the relay, by reading the database's log.

### 13. Scenario: orders are in the database, but the warehouse never heard of some of them. Where do you look?
First at how the event is published. If the code saves and then publishes, I look for restarts, broker outages or errors at the times of the missing orders: that is a dual write. If there is an outbox, I look for unsent rows and whether the relay runs. Then the consumer side: the lag, the dead-letter queue, or a second service on the same queue that takes half of the messages. To repair it, I publish the missing events again from the database, which is safe because the consumers are idempotent. The lasting fix is the outbox, with an alert on the age of the oldest unsent row.

## RabbitMQ

### 14. Explain exchanges, bindings and queues.
Producers publish to an exchange with a routing key. Bindings decide which queues get a copy: direct needs an equal key, topic matches patterns with `*` for one word and `#` for any number, and fanout sends to all. Each service has its own queue; the instances of a service share it. A message that matches nothing is dropped, unless it is published as mandatory.

### 15. What is prefetch, and what happens without it?
The highest number of unacknowledged messages a consumer may hold. Without it, the broker pushes everything to the consumers at once: a slow one hoards messages, memory grows, and new consumers get nothing. For long jobs I set one or a few, for quick ones a few dozen.

### 16. What do you need so that RabbitMQ doesn't lose a message?
A durable queue, better a quorum queue, a persistent message, publisher confirms on the sending side, and an ack after the work on the receiving side. With an outbox before the publishing, the chain has no gap. The price is that a message can arrive twice.

### 17. Scenario: the CPU of your consumers is at 100%, the logs are full of the same error, and nothing gets done. What is it?
Probably a poison message: the handler fails, puts the message back, and gets it again at once, for ever. I check the redelivered flag or the queue's redelivery rate. I stop it by rejecting without requeue, or by moving that message away. For later: a dead-letter exchange, a retry queue with a delay and a limit on the number of tries, or `x-delivery-limit` on a quorum queue, and an alert when the dead-letter queue isn't empty.

## Kafka

### 18. How does Kafka keep messages in order?
Only within a partition. The key decides the partition, so all events with the same key, for example an order id, stay in order. Without a key they are spread. Adding partitions later changes where a key goes, so I plan the number ahead.

### 19. What is a consumer group, and what happens in a rebalance?
Consumers with the same group id share the partitions, each partition belonging to exactly one of them, so the partitions limit how many can work in parallel. When one joins, leaves, dies or is silent for longer than the session timeout, the partitions are handed out again, and the new owner continues from the committed offset. Other groups read the same topic independently.

### 20. Which offset do you commit, and when?
The offset of the next message to read, so the last handled one plus one, and after the work is done. Committing before the work loses messages in a crash. After each message is safe but slow, so I usually commit every few messages or seconds and accept that a crash repeats those.

### 21. Scenario: the lag of one partition keeps growing, and the others are fine. What do you check?
That is not a general speed problem. Either a message that always fails blocks that partition, which I see as the same offset in the error log again and again, or a hot key sends it most of the traffic. For the poison message: a few attempts, then a dead-letter topic, so that the partition moves on. For the hot key: a better key, for example the order instead of the shop, or splitting that one key if its order doesn't matter.

### 22. Scenario: a job takes ten minutes, and Kafka delivers it again and again to different consumers. Why?
The handler runs longer than the session timeout, or `max.poll.interval.ms` in the Java client. The group thinks the consumer is dead, gives the partition to another one, and the first one's commit is refused. I call the heartbeat during the work or raise the limit. Better, the handler only records the job and commits, and a separate worker does it.

### 23. RabbitMQ or Kafka?
RabbitMQ is a queue: flexible routing, an acknowledgement per message, delayed retries, dead-lettering, and the message is gone after the ack. I'd take it for background jobs. Kafka is a log: events stay, several groups read independently and can replay, and order holds per key at a high volume. I'd take it for event streams. For a few jobs a second, a table in PostgreSQL or BullMQ on Redis may be enough.

## Data across services

### 24. What is a saga? Orchestration or choreography?
A saga replaces a distributed transaction with local transactions and compensations, run in reverse order if a step fails. With orchestration one service drives the steps and stores the state; with choreography the services react to each other's events. For two or three simple steps I'd use events; for longer flows with branches an orchestrator, because then I can see and change the flow in one place. Compensations are retried until they work, so they must be idempotent.

### 25. Scenario: a customer paid, but the order says "cancelled". How can that happen in a saga, and what do you do?
A timeout was treated as a failure. The payment call got no answer, the saga cancelled the order, but the charge had worked. Or the events were handled in the wrong order. For this customer: refund, or confirm the order again if there is stock. In the code: a timeout means "unknown", so ask the payment service for the status, or retry with the same key, before deciding. If the saga cancels anyway, its compensation must include a refund for the step whose result is unknown. And a daily reconciliation finds the cases that are left.

### 26. Scenario: users say that their change disappears after saving and comes back a few seconds later. What is it?
The page reads from a read model, or a database replica, that is a little behind the write. Nothing is lost, but it looks like it. I show the result of the write itself, or read from the owner for a short time after a write, or send the new version with the next read and wait until the read model has reached it. I also look at the lag: seconds are more than normal, so something in the projection is slow.

## Running it

### 27. How do you find out what happened to one request that went through six services?
With a trace id, created at the edge, sent in every header and message, and written into every structured log line. In Node it lives in `AsyncLocalStorage`. I'd use OpenTelemetry for it: it passes on the `traceparent` header and records spans, so I also see which service took the time.

### 28. How do you change an event that five services read?
I add optional fields and never rename or change the meaning of one. For a breaking change I use expand and contract: publish old and new together, move the consumers one by one, and then stop the old one. Consumers ignore unknown fields and types and convert old versions in one place, because a replay still contains them. A schema registry or contract tests stop incompatible changes before the deploy.

### 29. Scenario: the email provider was down for two hours, and now 300,000 messages wait in the queue. How do you catch up?
First I check whether the messages are still worth sending: a login code from two hours ago is not, so I drop what has expired. Then I start more consumers, but only as many as the provider's rate limit and my database can take, or I cause the next outage. If new, urgent messages would wait behind the old ones, I give them their own queue. The consumers must be idempotent, because some emails were sent before their ack got lost. I watch the age of the oldest message to see how long it will take. Later I add a TTL for messages that lose their value, and an alert on the age.
