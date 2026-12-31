---
id: idempotency
title: "Idempotency: doing it twice, effect once"
order: 4
minutes: 17
interviewWeight: 3
topics: [microservices, idempotency, idempotency key, at-least-once, exactly-once, inbox]
---

## step timed-out-payment
title: The payment timed out
kind: predict
minutes: 3
answer: 2

### concept
A request has three possible endings: a yes, a no, and **silence**. Silence can mean the request never arrived, the service crashed half-way, or everything worked and only the **answer** was lost. From the caller's side these look exactly the same.

So the caller has two choices, and each needs help from the other side:

- **don't retry**: the effect happens at most once, and maybe never;
- **retry**: the effect happens at least once, and maybe twice.

"Exactly once" delivery over a network doesn't exist. What you can build is **at-least-once delivery with an exactly-once effect**: retry until you get an answer, and make the receiver recognise a repeat. An operation that you can repeat without changing the result is called **idempotent**. "Set the status to paid" is idempotent by nature. "Charge 500 rupees" and "add 10 points" are not; they need a key.

### interview
After a timeout I don't know whether the work was done, because a lost request and a lost answer look the same. So for anything that matters I retry until I get an answer, and make the operation idempotent, so that a repeat has no second effect. Exactly-once delivery doesn't exist over a network; at-least-once delivery plus an idempotent receiver gives an exactly-once effect.

### task
The order service calls `POST /charges` with a timeout of 3 seconds and gets no answer in time. The payment provider's dashboard is not available. What is the safe next step?

### choices
1. Tell the customer the payment failed, and let them press Pay again.
2. Send the same request again without anything that marks it as a repeat.
3. Send it again with the same idempotency key as the first time.
4. Wait 3 more seconds, then treat it as paid.

### why
Nobody knows yet whether the card was charged. Telling the customer it failed, or simply sending it again, risks a second charge. Treating it as paid risks giving the goods away.

With the **same key**, the provider can tell a repeat from a new payment: if the first request worked, it returns that result again, and if it never arrived, it charges now. The key must belong to the **payment**, made once and saved with the order, not to the request: a new key for each attempt protects nothing.

## step idempotency-key
title: An idempotency key on the server
kind: code
lang: javascript
check: script
minutes: 8

### concept
Now the other side: you write the endpoint that recognises a repeat. The client sends a unique key with each **operation** (usually in the header `Idempotency-Key`). The server keeps a table of keys:

1. **Claim the key first**, by inserting a row. The primary key makes this safe: of two requests at the same moment, only one insert succeeds. "Look whether the key exists, then insert" is a race, and both can win it.
2. Do the work.
3. Save the **reply** with the key, so a repeat gets the very same answer.

The insert can find an old row. Then:

- finished, same request: return the saved reply;
- still running: answer **409**, "in progress"; the client asks again in a moment;
- same key, but a **different** request body: answer **422**. That is a bug in the client, and the saved reply would be a lie.

If the work fails before anything happened, delete the row, so that a retry can work. And one hole stays: a crash between the charge and saving the reply leaves the row "running" for ever. That is why you pass the **same key on** to the payment provider, and let such rows expire, so the retry is safe on their side too.

### interview
The client sends one key per operation. The server inserts the key into a table with a unique constraint before doing the work, so two parallel requests can't both pass, then stores the response with the key and returns it for repeats. A repeat that arrives while the first is running gets a 409, and the same key with a different body gets a 422. I pass the key on to the payment provider, which covers a crash between the charge and saving the result.

### task
Write `charge({ db, provider }, { key, body })`, where `body` is `{ orderId, amount }`. `provider.charge(body, key)` takes the money and resolves with `{ chargeId }`.

Use the table `idempotency` with the key as the row's `id`.

- First time: charge, then return `{ status: 201, body: { chargeId } }`.
- A repeat after it finished: return the **same reply** without charging.
- A repeat while the first is still running: `{ status: 409, body: { error: 'in progress' } }`.
- The same key with another `body`: `{ status: 422, body: { error: 'key reused' } }`, whether the first is finished or not.
- If the provider rejects: free the key, and let the error through.

A second insert with the same `id` rejects with the code `'DUPLICATE'`.

### hints
1. The insert is the check. Try it first; only when it fails because of a duplicate do you look at the existing row.
2. The row needs three things: which request it belongs to, whether it is finished, and the reply. Turning the body into text makes it easy to compare.
3. Put only the provider call in the part that can fail and free the key. A duplicate key must not delete the row of the request that is still running.

## step inbox
title: Each message counts once
kind: code
lang: javascript
check: script
minutes: 6

### concept
Message brokers deliver **at least once**. Your consumer will see the same message twice: after a crash, a lost ack or a producer that retried. So a consumer needs the same protection. This one is called the **inbox** (or "idempotent consumer").

Every message has a unique id. In **one database transaction**:

1. insert the message id into `processed_messages`;
2. make the change.

If the id is already there, the insert fails, and you skip the message quietly. Skipping is a success: the message must be acknowledged, or it comes back for ever.

Why one transaction? If you save the id first and crash, the change is lost: the repeat gets skipped. If you make the change first and crash, the repeat makes it again. Together, both exist or neither does. This works because the change is in your **own database**. For an effect outside, such as an email or a card, you pass a key along instead.

### interview
Consumers see duplicates, so I store the message id in a processed-messages table in the same transaction as the business change. If the id is already there, I skip the change and still acknowledge. Because both are saved together, a crash can't lose the change or apply it twice. For effects outside my database I pass an idempotency key to the other system.

### task
A customer gets loyalty points when a payment succeeds. Write `onPaymentSucceeded({ db }, event)`, where `event` is `{ id, customerId, points }`:

- add `points` to the row of the customer in the table `points` (`{ id: customerId, balance }`), creating the row if there is none;
- the same event (same `id`) again changes nothing and does **not** throw, also when both copies arrive at the same moment;
- if the database fails in the middle, **nothing** is saved and the error goes through, so that the broker delivers the event again.

Use the table `processed_messages` for the ids. `db.transaction(async (tx) => { … })` gives you a `tx` with the same functions as `db`.

### hints
1. Both writes belong in the same transaction, and inside it you must use the transaction's own functions.
2. The insert of the id tells you whether the event is a repeat. Its error has the code for a duplicate. Which errors may you swallow, and which not?
