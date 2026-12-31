---
id: calls
title: "Calling another service: timeouts and retries"
order: 2
minutes: 16
interviewWeight: 3
topics: [microservices, timeouts, retries, backoff, jitter, resilience]
---

## step timeout
title: No call without a timeout
kind: code
lang: javascript
check: script
minutes: 5

### concept
A service that is **down** is easy: the call fails at once. A service that is **slow** is what takes systems down. Every request that waits for it holds memory, a socket and often a database connection. Soon your service has none left, and it stops answering too, although nothing is wrong with it. That is a **cascading failure**.

So every call over the network gets a **timeout**. Choose it from numbers: a little above the slowest normal answer (the p99), and always below the time your own caller waits. If the user gives up after 3 seconds, a 30 second timeout protects nobody.

Two details:

- **Cancel the request, don't only stop waiting.** Racing the call against a timer leaves the request open in the background. An `AbortSignal` closes it.
- **A timeout means "I don't know".** The other side may have done the work after you gave up. For a read that is fine. For a payment it is the reason for idempotency keys, two lessons from here.

### interview
A slow dependency is more dangerous than a dead one, because waiting requests use up connections until my own service stops answering. So every network call has a timeout, set just above the dependency's p99 and below my caller's own limit, and I cancel the request with an AbortSignal instead of only ignoring it. After a timeout I don't know whether the work was done, so writes need to be idempotent before I retry them.

### task
Write `requestWithTimeout(net, service, request, timeoutMs)`:

- it resolves with the reply of `net.request(service, request, { signal })`;
- if there is no reply after `timeoutMs`, it **cancels the request** and rejects with an `Error` whose `code` is `'TIMEOUT'` and whose message names the service;
- every other error passes through unchanged.

### hints
1. The platform has a ready-made signal that aborts by itself after a number of milliseconds. The network client accepts a signal as its third argument.
2. When the signal fires, the request rejects with the signal's own error. Catch it, find out whether the signal is the reason, and throw your own error with the code; throw anything else again as it is.

## step retry-budget
title: Retries with jitter and a deadline
kind: code
lang: javascript
check: script
minutes: 7

### concept
Many failures last a moment: a restart, a dropped connection, a 503 during a deploy. A retry hides them. A careless retry makes an outage worse. The rules:

1. **Only what can succeed later.** No answer (`error.code`), 429, 502, 503, 504: yes. A 400, 404 or 409 will be the same next time: no.
2. **Back off exponentially**, with a cap: 100, 200, 400 ms… never more than, say, 2 s.
3. **Add jitter.** If a thousand clients failed at the same moment, they all come back at the same moment. With **full jitter** each waits a random time between 0 and the backoff, and the load spreads out.
4. **Have a budget.** Stop after a few attempts, and stop when the time your caller gives you is over. A perfect answer after the user has left is wasted work for everybody.
5. **Only repeat what is safe to repeat** (next lesson but one).

### interview
I retry only errors that can go away, such as connection errors, 429 and 503, never a validation error. The waits grow exponentially up to a cap, with full jitter so that clients don't come back in step. And there is a budget: a maximum number of attempts and an overall deadline taken from my caller's timeout, because retries that go on after the user left only add load.

### task
Write `withRetry(call, { attempts, baseMs, capMs, deadlineMs, random })`. `call()` returns a promise.

- Try at most `attempts` times in total and resolve with the first success.
- Retry only if the error has **no `status`** (nobody answered) or a status of **429, 502, 503 or 504**. Any other error rejects at once.
- Before retry number *n* (1, 2, 3…) wait `random() × min(capMs, baseMs × 2^(n − 1))` ms. `random` returns a number from 0 to 1, like `Math.random`.
- If that wait would end later than `deadlineMs` after the start, don't wait: reject with the last error.
- When the attempts are used up, reject with the last error.

### hints
1. Note the start time first. Then a loop over the attempts with a try and a catch inside is enough; everything interesting happens in the catch.
2. In the catch, decide in this order: is it worth a retry at all, was this the last attempt, how long is the wait, and does the wait still fit in the deadline. Only after all four do you wait and go round again.

## step retry-storm
title: Three layers that all retry
kind: predict
minutes: 4
answer: 3

### concept
Retries multiply. In a chain of services, each layer can't see that the layer below is already retrying. When the last service is overloaded, it gets more traffic exactly when it needs less. This is a **retry storm**, and it can keep a system down long after the first cause is gone.

What helps:

- **retry in one layer only**, usually the one closest to the failing call, or the one that knows whether the user still waits;
- a **retry budget**: allow retries for, say, 10% of the traffic and stop when more fails than that;
- a **circuit breaker**, the next lesson;
- the failing service says so: `429` or `503` with `Retry-After`, and clients respect it.

### interview
Retries at every layer multiply: three layers with three attempts each turn one click into twenty-seven calls on the service that is already in trouble. So I retry in one layer, with backoff, jitter and a budget, and put a circuit breaker in front so that callers stop altogether when most calls fail.

### task
A click goes through **gateway → orders → payments → bank API**. The gateway, orders and payments each make **up to 3 attempts** (1 try and 2 retries) for the call below them. The bank API is overloaded and every call to it fails.

How many calls does the bank get for one click?

### choices
1. 3
2. 7
3. 9
4. 27

### why
Payments calls the bank 3 times and then fails. Orders sees that failure and tries payments 3 times: 9 calls. The gateway tries orders 3 times: **3 × 3 × 3 = 27**.

If only payments retried, the bank would get 3.
