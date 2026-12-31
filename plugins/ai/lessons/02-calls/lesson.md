---
id: calls
title: Calling a model from Node
order: 2
minutes: 25
interviewWeight: 3
topics: [llm, chat completions, retries, backoff, rate limits, timeouts, idempotency]
---

## step first-call
title: The first call, by hand
kind: code
lang: javascript
check: script
minutes: 7

### concept
A chat model is one HTTP endpoint. You send a list of **messages**, and each has a role:

- `system`: your instructions. Who the assistant is, what it may do, in which form it answers;
- `user`: what the person wrote;
- `assistant`: what the model answered earlier.

The answer comes back with two things that people forget to look at:

- `finish_reason`: `stop` means the model was done. `length` means it hit your limit and the text **ends in the middle**. An answer that was cut off looks fine in a quick test and breaks your JSON in production;
- `usage`: how many tokens it really used. Save it from the first day.

SDKs do this call for you. Write it by hand once, and an SDK is no magic any more.

Two rules about the key: it stays on the **server**, never in the browser or a mobile app, and it never goes into a log. The one here is made up.

### interview
A chat call is a POST with a model name and a list of messages: system for my instructions, user and assistant for the conversation. I always read the finish reason, because "length" means that the answer was cut off, and I record the token usage. The key stays on the server, so the browser talks to my API and my API talks to the model.

### task
Write `askModel({ baseUrl, apiKey, model }, { system, user, maxTokens })` with `fetch`.

Send a `POST` to `<baseUrl>/chat/completions` with the headers `content-type: application/json` and `authorization: Bearer <apiKey>`, and this body:

```json
{
  "model": "…",
  "messages": [{ "role": "system", "content": "…" }, { "role": "user", "content": "…" }],
  "max_tokens": 200
}
```

The reply looks like this:

```json
{
  "choices": [{ "message": { "role": "assistant", "content": "…" }, "finish_reason": "stop" }],
  "usage": { "prompt_tokens": 20, "completion_tokens": 9 }
}
```

- Return `{ text, truncated, tokens: { input, output } }`. `truncated` is `true` when the answer was cut off by the limit.
- If the status is not 2xx, throw an `Error` with the number in `status`. When the body is JSON like `{ "error": { "message": "…" } }`, use that message. The body can also be an HTML page from a proxy.

### hints
1. `fetch` does not reject on a 401 or a 500. Look at the response before you read the answer from it.
2. Read the body of a failed response as text first, and then try to parse it. A page of HTML must not turn your useful error into a syntax error.

## step retry
title: Busy, slow or silent
kind: code
lang: javascript
check: script
minutes: 9

### concept
Model APIs fail more often than your database. They limit requests **and** tokens per minute (**429**), they are overloaded at times (**5xx**), and one answer can take thirty times as long as another. So every call gets:

- **a timeout.** Take it from your numbers: long enough for your longest normal answer, and shorter than your caller waits. A long answer needs streaming (the next lesson), not a timeout of five minutes;
- **a few retries**, only for what can go away: 429, 5xx, no answer, a timeout. A 400 (too long, a bad schema) or a 401 (a wrong key) will be the same next time;
- **the wait the server asks for.** A 429 often carries a `Retry-After`. If it says 20 seconds, trying after one second only uses up your limit. Without it: exponential backoff with **jitter**, a random part, so that your servers don't all come back in the same moment.

Two warnings. Vendors' SDKs often **retry by themselves**: if you wrap yours around that, the tries multiply. And a timeout doesn't undo the work: the model may have finished, and you may pay for the answer nobody read.

### interview
I give every model call a timeout and at most a few retries, only for 429, 5xx, timeouts and dropped connections. If the response has a Retry-After, I wait that long; otherwise exponential backoff with jitter. I check whether the SDK already retries, so that tries don't multiply. When 429s are normal and not an accident, retries are the wrong tool: then I need a queue with a rate limit, a smaller prompt or a higher quota.

### task
From here on you get `llm`. `llm.chat({ messages, signal })` resolves with `{ text, … }`. It rejects with an error that has a `status` (the server answered with an error; for a 429 there can also be `retryAfterMs`) or, when nothing came back, no `status`. If the `signal` fires, it rejects with the signal's reason.

Write `chatWithRetry(llm, request, { attempts, timeoutMs, baseMs, random })`:

- give each attempt `timeoutMs`, then cancel it with a signal;
- try again after a **429**, a status of **500 or more**, no answer, or a timeout. Any other error rejects at once;
- at most `attempts` attempts. After the last one, reject with its error, without another wait;
- before retry number *n* (1, 2, 3…) wait `retryAfterMs` if the error has it, else `random() × baseMs × 2^(n − 1)`.

### hints
1. A new signal for each attempt: the platform has a ready-made one that fires by itself after some milliseconds.
2. In the catch, ask two questions: can this go away by itself, and is there an attempt left? A missing `status` covers both a timeout and a dropped connection.

## step answer-once
title: One click, one answer
kind: code
lang: javascript
check: script
minutes: 9

### concept
A user presses "Answer" twice because nothing seems to happen. The browser loses its connection and sends the request again. A queue delivers a job twice. Each time you pay for a second answer, and the user may see two different ones. If the feature also **does** something (send the email, open the ticket), it happens twice.

A model call can't be made idempotent by itself, but **your endpoint** can. The client makes an id for the request, and you claim that id in the database **before** you call the model:

1. insert a row with the id and the status `running`. The primary key lets only one through, also with ten servers;
2. call the model;
3. save the answer in the row, with the status `done`.

Whoever comes second finds the row: a finished answer, or "still running", which the client can ask about again. "Look whether it is there, then insert" is not enough. Two requests at the same moment both see nothing.

If the call fails, take the claim away, or nobody can ever try again. A process that dies between 1 and 3 leaves `running` behind. Real systems add an expiry time to the claim. We leave that out here.

### interview
The client sends an idempotency key, and I insert it as a claim before I call the model, so a double click or a redelivered job finds the existing row instead of paying for a second answer. The unique key in the database decides who is first, not a check in memory. On failure I release the claim, and claims expire, in case a process dies half-way.

### task
Write `answerOnce({ llm, table }, { requestId, question })`. The table has `insert(id, row)`, which rejects with the `code` `'DUPLICATE'` when the id is there, and `get(id)`, `set(id, row)` and `remove(id)`.

- First request: claim the id with `{ status: 'running' }`, ask the model (one user message with the question), save `{ status: 'done', text }` and return that object.
- The same `requestId` again: don't call the model. Return the row as it is: `{ status: 'running' }` or `{ status: 'done', text }`.
- The model fails: remove the claim and reject with the model's error.
- Any other error from `insert` goes through.

### hints
1. Insert first and don't look first. The rejected insert is the answer to "was somebody here before me?"
2. Two separate try blocks make it clear: one around the claim, where a duplicate is normal, and one around the model call, where a failure has to clean up.
