---
id: production
title: "In production: a cache, a fallback, a monitor"
order: 14
minutes: 28
interviewWeight: 3
topics: [llm, semantic cache, llm monitoring, llm observability, llmops, model routing]
---

## step cache
title: The same question again
kind: code
lang: javascript
check: script
minutes: 10

### concept
In support, a few questions come all day. Three kinds of caches help, and they are often mixed up:

- **Prompt caching** at the vendor makes the repeated **beginning** of prompts cheaper (lesson 5). You still get a new answer each time.
- An **exact cache** in your system: the same question, the same answer, no call.
- A **semantic cache**: a **similar** question gets the saved answer. It embeds the question and looks for a near one.

The semantic cache saves more, and is dangerous, because "near" isn't "the same":

- "What does E-4012 mean?" and "What does E-4013 mean?" are nearly the same vector. The user gets the answer for the wrong code, quickly and with confidence. So compare **codes and numbers** exactly.
- "How do I cancel my plan?" and "How do I renew my plan?" are close as well. Set the threshold high, and test it with such pairs.

And the key needs everything that changes the answer: the **tenant** (or the user, if answers are personal), the **version of the prompt**, the model. A cache without the tenant in its key is a data leak: customer B reads the answer made from customer A's contract. When a document changes, its old answers must go too. A short lifetime is the simple way.

### interview
I use an exact cache first, on the normalised question plus tenant, prompt version and model, because it is safe. A semantic cache saves more, but it can return the answer to a different question, so I use a high threshold, require equal numbers and codes, and keep it inside the tenant. Entries expire, because the documents behind them change, and I never cache refusals or errors.

### task
Write `createCache({ embed, threshold, ttlMs })`. `embed(text)` resolves with a normalised vector. It returns an object with two async functions:

- `set(scope, question, answer)`: saves an answer. The `scope` is `{ tenantId, promptVersion }`.
- `get(scope, question)`: resolves with the answer, or `null`.

A saved entry fits when it has the same `tenantId` and `promptVersion`, is younger than `ttlMs`, and one of these is true:

1. **exact**: the questions are equal without regard to upper and lower case, extra spaces, and `?`, `!` or `.` at the end. For an exact hit don't call `embed`;
2. **similar**: the dot product of the vectors is at least `threshold`, **and** both questions contain the same words with digits in them, such as `E-4012` or `30`. If several fit, take the most similar.

If there is no entry in the scope at all, don't call `embed` either.

### hints
1. Filter first by scope and age. Both kinds of hit only look at what is left.
2. For the codes, collect the words with a digit from both questions, sorted, and compare the two lists as one text.
3. Save the vector together with the entry. Otherwise you embed every old question again at each `get`.

## step fallback
title: Small first, large when needed
kind: code
lang: javascript
check: script
minutes: 9

### concept
Vendors offer models in sizes. A small one is often many times cheaper and faster, and good enough for a label, a short summary or a simple answer. **Routing** uses that:

- **by task**: the classifier uses the small model, the contract analysis the large one. That is just a table in your code, and it is where you should start;
- **by result**: try the small one, **check** its answer, and ask the large one only if the check fails. This works when code can judge the answer: valid JSON, a citation, a fitting label.

**Fallback** is about failure: when a model is down or overloaded, another one takes over, maybe at another vendor. A few things to know before you rely on it:

- the second model needs its **own** tested prompt. The same words can work worse there, so your golden set must run against both;
- only fall back on failures that another model can solve. A 400 (your request is wrong) is wrong everywhere;
- it must be **visible**. If the small model fails for a week and everything runs on the large one, you find out from the bill.

### interview
I route by task first: simple jobs go to a small model, hard ones to a large one. Where code can check the result, I try the small one and escalate only when validation fails. For outages there is a fallback model, tested with the same evaluation set, with a timeout per attempt. I log which model answered and why, because a silent fallback hides an incident and changes the cost.

### task
Write `chatWithFallback(llm, request, { models, timeoutMs, accept })`. `models` is a list of names, for example `['small', 'large']`, the first choice first.

- Ask one model after the other with `llm.chat({ ...request, model, signal })`, and give each attempt `timeoutMs`.
- If `accept(reply)` returns true, resolve with `{ text, model, tried }`. `tried` lists the models before it, each as `{ model, reason }`.
- Go on to the next model when the reply isn't accepted (reason `'rejected'`), when there was no answer in time (`'timeout'`), or for another failure (`'status 503'` with the real number, or `'no answer'` when there is none).
- A status of **400, 401 or 403** means that the next model won't help: reject at once with that error.
- When all have failed: throw an `Error` with the `code` `'ALL_FAILED'` and the list in `tried`.

### hints
1. How do you tell a timeout from a broken connection? The signal that you made knows whether it has fired.
2. Each round ends in one of three ways: return, throw, or a new entry in the list. After the loop there is only the failure left.

## step monitor
title: What you can see at three in the morning
kind: code
lang: javascript
check: script
minutes: 9

### concept
A model feature can fail while every request returns 200. The answers get worse, slower or more expensive, and no alarm goes off. So measure per call:

- **latency**: total, and to the first token. Look at the **p95** and not the mean, because a few very slow answers hide in a mean;
- **tokens and cost**, per feature and per customer. One customer with a script can be half of your bill;
- **errors** by kind: 429, timeouts, invalid replies, repairs, fallbacks;
- **quality signals**: the share of refusals and of answers without a citation, thumbs down, and how often people ask for a person afterwards. Run the golden set every night against the real model, too. Vendors change things.

Each record needs the **model** and the **prompt version**. Otherwise you see that something changed but not what.

And the record has **no text**: no question, no answer. If you need examples, sample a few, redact them, and keep them in a place with access rights and a date of deletion.

Alerts: cost per hour, error rate, p95, and a jump in the share of refusals. That last one often shows a broken import before any customer calls.

### interview
For each call I record model, prompt version, latency, time to first token, tokens, cost and the outcome, without the text. I watch p95 latency, cost per feature and customer, error and fallback rates, and quality signals such as the refusal rate, and I run the golden set regularly in production. A sudden jump in refusals usually means that the retrieval broke, not the model.

### task
Write two functions.

`monitored(llm, { log, prices, feature })` returns an object with `chat(request)`, which calls `llm.chat(request)`, returns the same reply or rejects with the same error, and calls `log(record)` exactly once per call with

`{ feature, promptVersion, model, ms, input, output, cost, outcome }`

- `promptVersion` is taken from `request.promptVersion`. `model` is from the reply, or `request.model` when the call failed;
- `ms` is the time the call took. `input` and `output` are the tokens of the reply's `usage`;
- `cost` is `(input × prices[model].input + output × prices[model].output) / 1,000,000`, since prices are per million tokens. A model without a price has the cost `null`, so that nobody mistakes it for free;
- `outcome` is `'ok'`, or `'cut_off'` when `finish` is `'length'`. For a failed call it is `'status 429'` with the real number, or `'no_answer'`; then the tokens and the cost are 0;
- if `log` itself throws, the user still gets the answer.

`summarize(records)` returns `{ calls, errorRate, p95, cost }`:

- `errorRate`: the share of the records whose outcome is neither `'ok'` nor `'cut_off'`;
- `p95`: sort the times; the value at place `⌈0.95 × n⌉`, counted from 1;
- `cost`: the sum, with `null` as 0. With no records at all, everything is 0.

### hints
1. The time is measured and the record is written in both cases, for success and for failure. Decide what differs, and keep the rest in one place.
2. Write the record from a list of fields that you choose. If you copy the whole request into it, the customer's text is in your log.
