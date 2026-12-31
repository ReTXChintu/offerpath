---
id: hybrid-search
title: Hybrid search and re-ranking
order: 9
minutes: 21
interviewWeight: 3
topics: [hybrid search, bm25, full-text search, reciprocal rank fusion, reranking, rag]
---

## step codes
title: The question about E-4012
kind: predict
minutes: 4
answer: 2

### concept
Embeddings are good at **meaning** and weak at **exact strings**: error codes, order numbers, product names, version numbers, rare surnames. "E-4012" and "E-5007" are nearly the same to them: some error code.

**Keyword search** is the opposite. The usual formula is **BM25**: a word counts more the rarer it is in the collection, a repeated word counts less each time, and long texts get no advantage. It finds "E-4012" at once, and finds nothing for "How do I get my money back?" when the page only says "refund".

In this lab's document set you can see both:

| Question | Vector search, first | Keyword search, first |
|---|---|---|
| How do I get my money back? | Refunds | nothing |
| What does E-4012 mean? | the page part about **E-5007** | the part about **E-4012** |

(PostgreSQL has a built-in full-text search. Its ranking isn't BM25, but it plays the same role. Search engines such as Elasticsearch use BM25.)

### interview
Vector search finds paraphrases and fails on exact identifiers; keyword search does the reverse. Support questions have both, so I run the two and merge the results. That is hybrid search, and it is often the cheapest big improvement in a RAG system, because no prompt can repair an answer when the right chunk was never found.

### task
Customers often ask about error codes, and the assistant explains the **wrong** code, politely and with a citation. The search uses vectors only. What is the best fix?

### choices
1. Add to the prompt: "Make sure that the error code is the right one."
2. Take the best 50 chunks instead of the best 5, so that the right one is probably among them.
3. Run a keyword search as well, and merge both result lists.
4. Switch to an embedding model with more dimensions.

### why
The model never saw the right chunk, so no sentence in the prompt can help. Fifty chunks are expensive and slow, bury the right one among similar ones, and still don't promise anything. A bigger embedding model has the same weakness, because an error code has no meaning to learn.

A keyword search is made for exactly this. The next step merges the two.

## step fuse
title: Merge two rankings
kind: code
lang: javascript
check: script
minutes: 8

### concept
How do you merge the two lists? Not by the scores: a cosine similarity of 0.62 and a BM25 score of 7.4 have nothing to do with each other, and weights that you tune today are wrong after the next change.

**Reciprocal rank fusion** (RRF) ignores the scores and uses only the **places**. For each list a row is in, it gets

`1 / (60 + place)`

with the place counted from 1, and the parts are added up. A row that is good in both lists beats one that is first in only one. The 60 keeps the first place from deciding everything. It is a usual value, and it rarely needs tuning.

Take **more candidates than you need** from each search, say 20, and cut to k after merging. A row at place 7 in both lists may be the best of all.

And the access filter goes into **both** searches. It is easy to add the second search and forget it there.

### interview
I merge the rankings with reciprocal rank fusion, because BM25 and cosine scores are on different scales. RRF only needs the ranks: each list gives one over sixty plus rank, and the sums decide. I fetch about twenty candidates from each side, with the same access filter on both, and cut to the final five after the merge or after a re-ranking step.

### task
Write two functions:

- `fuse(lists, k)`: `lists` is a list of rankings, each a list of rows with an `id`, best first. Return the best `k` rows by RRF, best first, each row once. With equal sums, the row that appears first in the earlier list comes first.
- `hybridSearch({ llm, store }, question, { k, where })`: embed the question with `llm.embed([question])`, run `store.vectorSearch(vector, { k: 20, where })` and `store.keywordSearch(question, { k: 20, where })`, and return the best `k` of both.

### hints
1. A Map from id to `{ row, sum }` collects the parts. It also remembers the order in which the rows came, and `sort` keeps that order for equal sums.
2. `llm.embed` takes a list and gives a list, also for a single question.

## step rerank
title: Let a model sort the finalists
kind: code
lang: javascript
check: script
minutes: 9

### concept
Search compares the question with a **summary** of each chunk, its vector. A **re-ranker** reads the question and each candidate **together**, and judges whether this text answers this question. That is much more exact, and much slower, so it only sees the finalists: search brings 20, the re-ranker picks the best 5.

Usually this is a small special model (a cross-encoder), as a hosted service or on your own server. A chat model can do it too, as here: number the candidates and ask for the best numbers.

A re-ranker is an **improvement, not a requirement**. If it is slow or fails, the order of the search is still quite good. So:

- give it a short timeout;
- check its answer: it can invent a number, repeat one, or forget some;
- on any problem go on with the old order, and count how often that happens.

That is **graceful degradation**. The user gets a slightly worse answer instead of an error.

### interview
Retrieval is in two stages: a cheap search brings about twenty candidates, and a re-ranker, usually a cross-encoder, reads the question together with each one and picks the best five. It raises precision, so fewer irrelevant chunks reach the prompt. It is optional at run time: with a timeout, and with a fallback to the search order when it fails.

### task
Write `rerank(llm, question, rows, { k, timeoutMs })`. `rows` are `{ id, text }`, best first by the search.

- One call to `llm.chat({ messages, schema, temperature: 0, signal })`. The prompt has the question and the text of **every** row, numbered from 1: `[1] …`, `[2] …`. Ask for `{ "best": [3, 1] }`, the numbers in order, best first. The reply's `text` is that JSON. A schema for it is given.
- Return the `k` best rows in that order. Ignore numbers that don't exist and repeated ones. If fewer than `k` are left, fill up with the other rows in their old order.
- If the call fails, takes longer than `timeoutMs`, or the reply is no JSON of that shape: return the first `k` rows of the old order. Never throw.
- With no rows, or only one, don't call the model.

### hints
1. If you put the rows the model named first and all the rows after them, and then keep each row only once, filling up comes for free. A Set keeps the order in which things were added.
2. One try block around the call **and** the parsing leads every problem to the same fallback. Think of replies like `null` or `{"best":"2"}` too.
