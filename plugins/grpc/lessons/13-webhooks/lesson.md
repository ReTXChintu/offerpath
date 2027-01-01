---
id: webhooks
title: Webhooks done properly
order: 13
minutes: 24
interviewWeight: 3
topics: [webhooks]
---

## step receive
title: Receive one
kind: code
lang: javascript
check: script
minutes: 13

### concept
A **webhook** is an HTTP request in the other direction: you give a payment provider an address, and it calls you when something happened. Simple, and full of holes, because that address is public. **Anybody** can send `{ "type": "payment.succeeded" }` to it.

So the sender signs each request. Stripe's way looks about like this, and most others are close to it:

```text
x-signature: t=1767603600,v1=5257a869e7ecebeda32affa62cdca3fa51cad7e77a0e56ff536d0ce8e108d8bd

v1 = HMAC-SHA256(secret, t + "." + body)     in hex
```

What you have to get right:

- **The raw body.** The signature is over the exact bytes. If you parse the JSON and write it again, a space or the order of the keys changes, and the signature is wrong. With Express you need `express.raw()` on this route.
- **The time is part of the signature.** Without it, somebody who once recorded a request could send it again in a year. Accept only 5 minutes of difference.
- **Compare in constant time** with `timingSafeEqual`, so that the time of the answer tells nobody how much of a guess was right.
- **Two secrets for a while.** When a secret is replaced, the old and the new one are valid for some hours.

And then the delivery itself:

- **The same event comes more than once.** The sender didn't get your answer and tries again. Remember the ids.
- **Answer fast.** Senders wait a few seconds. Put the event into a queue, answer 200, and do the work afterwards.
- **If you can't take it, say so.** A 500 is good: the sender comes again. But then the id must not count as handled.

### interview
I verify an HMAC over the raw body and a timestamp, in constant time, and reject anything older than five minutes, so a recorded request can't be replayed. I store the event id before I do anything, because webhooks arrive at least once. The handler only puts the event into a queue and answers 200. If that fails, I release the id and answer 500, so that the sender tries again.

### task
Write `createReceiver({ secrets, seen, queue })`. It returns the handler `(req, res)` for POST requests with an event `{ id, type, … }`.

- The header `x-signature` has `t` (seconds) and one or more `v1`. The request is good if one of the `v1` fits one of the `secrets`.
- No header, a broken one, a wrong signature, or a time more than **300 seconds** away from now: 401, and nothing else happens.
- `await seen.claim(id)` is `true` for a new id and `false` for one that is there already. A known event: 200, and it isn't put into the queue.
- A new event: `await queue.push(event)`, then 200.
- `queue.push` fails: `await seen.release(id)` and 500.

### hints
1. Collect the body as bytes, check the signature over these bytes, and only then parse it.
2. `timingSafeEqual` throws when its two arguments have different lengths. A header written by a stranger can have any length.
3. Time and body go into the HMAC one after the other: `update` may be called several times.

## step deliver
title: Send one
kind: code
lang: javascript
check: script
minutes: 11

### concept
Sooner or later your own product has webhooks, and now you are the one who calls servers you know nothing about. They are slow, they are down, they have moved, they answer 200 and lose the event. Your part of the deal:

- **Try again, patiently.** First after seconds, then minutes, then hours. Providers keep trying for one to three days, so that a customer's outage at the weekend costs nothing.
- **The same id each time.** The receiver can only recognise a repetition by that.
- **A fresh signature each time.** The timestamp is part of it, and the receiver refuses an old one.
- **A limit for each try.** Somebody who never answers must not hold your worker.
- **Only a 2xx is a success.** A redirect isn't: if you follow it, the signed event goes to an address nobody has registered. It can even lead into your own network.
- **410 Gone** means "stop, for good". Turn the webhook off and tell the customer.

All of this happens in a background worker, never in the request that caused the event.

### interview
I deliver webhooks from a queue with retries over hours or days, and exponential delays. Each attempt has the same event id, so that the receiver can remove duplicates, and a fresh timestamp and signature. I set a timeout, I don't follow redirects, and 410 turns the endpoint off. Customers can see the failed deliveries and send them again.

### task
Write `deliver(event, { url, secret, delays })`. `delays` has the waits in ms before each further attempt: with `[5000, 60000]` there are at most three.

- `POST` the event as JSON, with the headers `content-type: application/json`, `x-event-id` and `x-signature` (`t=…,v1=…` as in the last step). The body is the same bytes at every attempt.
- Any 2xx: resolve with `{ delivered: true, attempts }`.
- Anything else, no connection, or no answer within **10 seconds**: wait, then try again. Don't follow redirects.
- **410**: stop at once and resolve with `{ delivered: false, attempts, gone: true }`.
- All attempts used up: resolve with `{ delivered: false, attempts, gone: false }`. It never rejects.

### hints
1. `fetch` follows redirects unless you tell it otherwise, and takes a signal for the time limit.
2. Write one function for a single attempt that returns the status, or 0 when there was none. The loop around it stays short.
3. The signature needs the current time in whole seconds, so it belongs into the attempt and not in front of the loop.
