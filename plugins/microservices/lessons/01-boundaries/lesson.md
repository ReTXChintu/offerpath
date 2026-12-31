---
id: boundaries
title: Service boundaries, and when not to split
order: 1
minutes: 13
interviewWeight: 3
topics: [microservices, service boundaries, modular monolith, database per service]
---

## step this-lab
title: How this lab works
kind: read
minutes: 3

### concept
In this lab you write the code that makes services reliable: the timeout, the retry, the idempotency check, the consumer that survives a crash. Every exercise is a function that gets its connections as arguments, for example `placeOrder({ db, net }, order)`, and the checks run it in a small world where things go wrong on purpose.

Be clear about what is real here:

- **Node is real.** Your code is a normal ES module.
- **The brokers are models.** Kafka needs a JVM and RabbitMQ needs Erlang, so this lab ships **small in-process models** of both instead. Their client calls are shaped like the real libraries, `kafkajs` and `amqplib`, and they behave like the real thing where a lesson depends on it: order only inside a partition, redelivery after a crash, committed offsets that survive a restart, dead-letter queues.
- **The network and the database are models too.** `net.request('payments', { method, path, body })` calls another service. Like axios, it rejects on a status of 400 or more, with `error.status`, or with `error.code` when nothing answered. `db` has `insert`, `get`, `update`, `upsert`, `find` and `transaction`.
- **Time is virtual.** `setTimeout`, `Date.now()` and `AbortSignal.timeout` run on a clock the checks move forward, so "wait 30 seconds" takes no time.

### Where the models simplify
- **Kafka**: one broker, so no replicas or leader elections; no transactions or retention; every rebalance stops the whole group.
- **RabbitMQ**: one node with no disk or replication; no priorities or streams.
- **The database**: runs one transaction at a time, and its only unique column is `id`.
- **The network**: latency is spent on the way in, and replies come back at once.

So this lab teaches the ideas and the client code. It does not teach running a cluster: don't tell an interviewer you have operated Kafka because of it. "I know the consumer model and I have practised the failure cases" is a true sentence, and a good one.

### interview
If asked about brokers you have not run in production, be exact: "I know the model well: partitions, consumer groups, offsets, acknowledgements and dead-letter queues, and I have practised the failure cases in code. I have not operated a cluster." Then show the depth by explaining what happens when a consumer dies half-way.

## step split-or-not
title: Split it, or not yet?
kind: predict
minutes: 4
answer: 1

### concept
A microservice buys **independence**: a team can deploy, scale and fail on its own. You pay with everything a network adds: calls that time out, data that is briefly out of date, no transaction across services, tracing, versioned APIs, and more to run.

Good reasons to split a part out:

- a **different team** owns it and waits for others' deploys;
- it **scales differently** (image processing next to a small API);
- it must **fail separately**, or has other security needs (card data).

Weak reasons: "the code is messy", "microservices are modern", "the tables are big". A messy monolith becomes a messy distributed system, which is worse.

The usual middle step is a **modular monolith**: one deploy, but modules with clear borders that talk through functions and never read each other's tables. When a real reason comes, a clean module is easy to take out.

Cut along **business capabilities** (orders, payments, inventory), not technical layers ("the database service"). A good test: can this service do its main job when the others are down? If two services must always change and deploy together, the border is in the wrong place, and you have a **distributed monolith**: all of the costs, none of the independence.

### interview
I split for a reason I can name: a team that needs to deploy alone, a part that scales differently, or one that must fail or be secured separately. Until then I prefer a modular monolith with clear module borders and separate tables, because every split adds timeouts, eventual consistency and tracing. The warning sign of a bad split is two services that always change and deploy together.

### task
A start-up has **one team of five**, one Node API and one PostgreSQL. Deploys take 6 minutes. The code for orders and billing is tangled: billing functions read and write order tables directly, and changes often break the other side. The CTO asks for microservices to fix this.

What do you recommend first?

### choices
1. Split orders and billing into two services now, so that they can't break each other.
2. Keep one deploy, but make orders and billing modules with their own tables and a small public interface; split later if a real reason comes.
3. Make a "database service" that all code must call, so that nobody writes SQL directly.
4. Split into two services that share the same database, to avoid a data migration.

### why
The problem is **coupling**, and one team with fast deploys has no need for independent deploys. Modules with their own tables fix the coupling at no network cost, and they are the first step of a split anyway.

Splitting now would turn tangled function calls into tangled network calls. A database service is a technical layer: every change touches it. Two services on one database can still break each other through the tables, so that is a distributed monolith.

## step ask-the-owner
title: Ask the owner, don't read its tables
kind: code
lang: javascript
check: script
minutes: 6

### concept
**Database per service**: a service's tables are its private code. Others use its **API** or its **events**. If the order service reads the `stock` table of the inventory service, then inventory can't rename a column, move to another database or change what "in stock" means without breaking orders, and nobody finds out before production.

There is a second bug hiding in "read the stock, then place the order": between the reading and the placing, someone else can buy the last item. The owner can do both at once. So don't ask "how many are left?", ask for what you **want**: "reserve 2 of these for order 17". The answer is yes or no, and the rule stays in one place.

The price is that the call can fail. Decide what the caller gets then: here, no reservation means no order, and the client hears "try again later" (503), not "out of stock".

### interview
Each service owns its data, and others go through its API or events, so the schema can change without breaking anyone. I also design the call around the intention: "reserve two for this order" instead of "read the stock and decide", because the owner can check and reserve in one step, and the business rule stays in one service.

### task
The order service reads the inventory team's database directly. Next week they rename a column. Change `placeOrder({ db, net }, { id, sku, quantity })` to use their API instead:

- `POST /reservations` on the service `inventory`, with the body `{ orderId, sku, quantity }`. It replies 201 when it reserved the items, and **409** when there are not enough;
- reserved: save `{ id, sku, quantity, status: 'placed' }` in the table `orders` and return `{ status: 201, body: { id, status: 'placed' } }`;
- 409: save nothing and return `{ status: 409, body: { error: 'out of stock' } }`;
- any other failure: save nothing and return `{ status: 503, body: { error: 'try again later' } }`.

### hints
1. A reply of 409 makes the request reject, like in axios. So the "out of stock" answer arrives where errors arrive.
2. Look at the status on the error to tell "the owner said no" from "nobody answered". Save the order only after the reservation succeeded.
