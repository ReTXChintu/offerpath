---
id: project
title: "Project: a support API that cites or refuses"
order: 15
minutes: 45
interviewWeight: 3
topics: [rag, llm, project, streaming, hybrid search, llm evaluation]
project: true
---

## concept
You build the answer service of Tidewell, the invented booking app whose help centre you have been searching all the time.

```text
documents ──► ingest ──► store (chunks, vectors, who may see them)
                                      │
POST /answers ──► session ──► retrieve ──► model ──► stream to the browser
                                 │            │
                             nothing      NO_ANSWER ──► an honest refusal
                                 
golden set ──► evaluation ──► ship, or don't
```

Three steps: the knowledge (ingest and hybrid retrieval with an access filter), the API (streaming, sources, refusal), and the evaluation with a pass mark that can say no. Everything in it you have written before in some form. New is that the parts have to fit together.

The model is still the scripted stand-in and the embeddings are still the hand-made table. The code around them is what you would write for real.

## interview
A way to tell it: "I built a small support-answer API. Documents are chunked by section and stored with tenant and audience. Retrieval is hybrid, with the access filter from the session inside both searches. The answer is streamed with citations, and there are two gates for 'I don't know': no good chunk, or the model says so. An evaluation with a golden set checks recall, facts, refusals and access, and a failing access case blocks the release whatever the average says." Say that it was a learning project with a scripted model, and what you would measure next with a real one.

## step knowledge
title: Ingest and retrieve
kind: code
lang: javascript
check: script
minutes: 14

### concept
The store has to match the documents after every import, and nobody may find what isn't meant for them.

What you use from the earlier lessons:

- **a hash per chunk**, so that a nightly import embeds only what changed, and **leftovers go**, also when a whole document disappeared;
- **both searches with the same filter**, made from the session, closed when in doubt;
- **a threshold**, so that a question about the weather finds nothing.

The threshold belongs to the vector search only. A keyword hit has its own scale, and "E-4012" gets a low vector score although it is the perfect hit. So: first drop the weak vector hits, then fuse.

### interview
The import is idempotent: unchanged chunks keep their vectors, changed ones are embedded again, and rows without a document are removed. Retrieval runs vector and keyword search with the same access filter, drops weak vector hits, and fuses the rankings. If nothing is left, the question is outside of our documents, and I can say so without calling the model.

### task
`chunksOf(doc)` (one chunk per section, with its metadata), `hashOf(text)` and `fuse(lists, k)` are given.

`ingest({ llm, store }, docs)`: `docs` are **all** documents as they are now.

- `store.list()` gives all old rows. Embed only the chunks whose hash no old row has, at most 100 per `llm.embed` call. No new texts, no call.
- Upsert every chunk as `{ ...chunk, hash, vector }`, then remove all rows whose chunk no longer exists.
- Return `{ chunks, embedded, removed }`, three numbers.

`retrieve({ llm, store }, user, question, k)`:

- `user` is `{ tenantId, role }`. Rows of the user's tenant and `'public'`; `audience` `'customer'` for customers, and also `'staff'` for the role `'staff'`. Without a user, a tenant or a known role: throw with the `code` `'NO_ACCESS'`, before any search.
- 20 candidates from each search, with the filter as `where`. Drop vector hits with a `score` below `MIN_SCORE`. Fuse and return the best `k`.

### hints
1. In `ingest`, collect three things from the old rows first: their ids, and which vector belongs to which hash. After that it is: embed, upsert, remove.
2. The filter is a small function of its own that returns `where` or throws. Call it on the first line of `retrieve`.

## step answers
title: The endpoint
kind: code
lang: javascript
check: script
minutes: 16

### concept
Streaming and checking pull in opposite directions. You can only check the citations when the answer is **complete**, and by then the user has already read it. What is out can't be taken back. So divide it:

- **Before** the first piece: everything that you can know. Is the user signed in, is the question valid, did retrieval find anything?
- **At the first pieces**: hold back while the answer could still become `NO_ANSWER`. The user must never see `NO_` appear on the screen. As soon as the text is clearly something else, send what you kept.
- **At the end**: check the citations and send the result in the last event. If it is `unsupported`, the page replaces the text with a refusal. If showing a wrong text for a second is not acceptable in your product, don't stream: check first, and then show.

### interview
I check access, input and retrieval before the first byte, so those failures have real status codes. While streaming, I hold back the first characters until it is clear that the answer isn't the refusal token. Citations can only be validated at the end, so the final event carries the status and the sources, and the page replaces an unsupported answer. For sensitive answers I would not stream at all.

### task
Write `handler({ llm, retrieve, sessions }, req, res)` for `POST /answers`. `buildMessages(question, chunks)`, `citedChunks(text, chunks)` (the cited chunks, or `null` after an invented number) and `readJson(req)` are given.

1. `sessions.get(token)` gives the user for the header `authorization: Bearer <token>`, or `undefined`: then **401**.
2. The body is `{ "question": "…" }`, a text with 1 to 500 characters that isn't only spaces. Anything else, broken JSON too: **400**.
3. `retrieve(user, question)` resolves with the chunks.
4. The answer is a stream of server-sent events, status 200: `data: {"text":"…"}` for each piece, and at the end `event: done` with `data: {"status":"…","sources":[{"docId":"…","title":"…"}]}`:
   - `answered`: with the cited documents, each document once;
   - `unknown`: no chunks (then don't call the model), or the model replied `NO_ANSWER`. The text is `REFUSAL`, and there are no sources;
   - `unsupported`: no citation, or an invented one. No sources.
5. Never send a part of `NO_ANSWER`. Everything else goes out as soon as possible.
6. The model or the retrieval fails before anything was sent: **503**. Later: `event: error` with `data: {"message":"The answer broke off."}`, then end. The browser leaves: abort the model's stream.

401, 400 and 503 have a JSON body `{ "error": "…" }`.

### hints
1. Write two small helpers first: one that ends with a status and a JSON error, and one that sends an event and, if needed, the headers before it.
2. For holding back, collect the whole text. Ask about the trimmed text: could it still become `NO_ANSWER`? That is so while the word begins with the text, or the text with the word.
3. After the loop there are three cases: it is still held back, there are no cited chunks, or everything is fine.

## step evaluate
title: The gate before the release
kind: code
lang: javascript
check: script
minutes: 15

### concept
The service works for the questions you tried. Now write the thing that tells you after **every** change whether it still does.

It runs the golden set through the real `retrieve` and the real `answer`, and judges with rules in code, so that it can run in CI. (The judge model from lesson 11 would come after these rules, for wording that code can't check.) Two things are special:

- a **forbidden** document counts as a failure as soon as it is **retrieved**, even if the answer didn't use it. The next model or the next prompt might;
- a case that **crashes** is a failed case, and the others still run. An evaluation that stops at the first error tells you about one problem per run.

The checks break the service on purpose in several ways, and your evaluation has to notice each one.

### interview
My evaluation runs a golden set through the real pipeline in CI and checks retrieval recall, required facts, citations, refusals and forbidden documents. A forbidden document in the retrieved chunks fails the case even if the answer looks harmless. The release needs the pass mark and zero failed critical cases, and I verified the evaluation itself by breaking the service on purpose.

### task
Write `evaluate({ retrieve, answer }, cases, { passMark })`.

- `retrieve(user, question)` resolves with chunks that have a `docId`. `answer(user, question)` resolves with `{ status, text, sources }`; the sources have a `docId`.
- A case is `{ id, user, question, relevant, mustInclude, forbidden, refuse, critical }`. All fields after `question` may be missing.

A case **passes** when all of this is true:

- no document in `forbidden` is among the retrieved chunks or the sources;
- with `refuse: true` the status is not `'answered'`. Otherwise it **is** `'answered'`;
- the text contains every string in `mustInclude`, whatever the case of the letters;
- if there is a `relevant` list (and `refuse` isn't set), at least one source is in it;
- nothing threw.

Return `{ passRate, recall, failures, ship }`:

- `recall`: for the cases with a non-empty `relevant`, the share of it among the retrieved documents; then the mean. A case whose `retrieve` threw counts 0. Without such cases it is 1;
- `failures`: `{ id, critical, reason }` for each failed case, in the order of the cases, with `critical` as `true` or `false` and a reason in your words;
- `ship`: `passRate ≥ passMark`, and no critical case failed. An empty set never ships.

### hints
1. One function per case, which returns its recall and a reason or `null`. Wrap the call to it, not the whole loop, in a try.
2. Check the forbidden documents first. It is the worst failure, so its reason should win.
3. Keep the recall that you already have when `answer` throws afterwards: the search did its part.
