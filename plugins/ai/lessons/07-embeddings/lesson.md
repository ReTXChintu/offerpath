---
id: embeddings
title: Embeddings and chunking
order: 7
minutes: 25
interviewWeight: 3
topics: [embeddings, cosine similarity, chunking, rag, ingestion]
---

## step cosine
title: Near in meaning, near in space
kind: code
lang: javascript
check: script
minutes: 6

### concept
An **embedding** is a list of numbers, often several hundred to a few thousand, that a model makes from a text. Texts with a similar meaning get lists that point in a similar **direction**. "How do I get my money back?" lands near "Refund policy", although they share no word. So a search by meaning becomes a search for near vectors.

"Similar direction" is measured with **cosine similarity**: the dot product divided by the two lengths.

- 1: the same direction; 0: nothing in common; −1: opposite.
- The length doesn't count, only the direction.

If all vectors have the length 1, the division falls away and the dot product alone is enough. That is why many stores ask for **normalised** vectors, and many models return them so. Look it up for yours, and use the distance the model was made for.

Two rules:

- **Never mix models.** Vectors of two models can't be compared, even if they have the same number of dimensions. If you change the model, you embed **everything** again.
- A score is no percentage. What counts as "near" differs from model to model, so find the threshold with your own examples.

In this lab the embedding function is a small hand-made table instead of a learned model. The maths around it is the real thing.

### interview
An embedding maps text to a vector, so that similar meanings point in similar directions. I compare them with cosine similarity, which is the dot product divided by both lengths; with normalised vectors the dot product is enough. Vectors of different models are not comparable, so a new embedding model means embedding the whole collection again, usually into a second index that I switch to when it is complete.

### task
Write two functions:

- `cosine(a, b)`: the cosine similarity of two lists of numbers. If one of them is all zeros, return 0. If they have different lengths, throw: somebody mixed two models.
- `normalize(v)`: a new list with the same direction and the length 1. A list of zeros stays as it is.

### hints
1. One loop can collect all three sums at once: the products, and the squares of each list.
2. The length of a vector is the square root of the sum of its squares. Dividing by a length of zero gives NaN, and a NaN in a sort puts your results in a random order without any error.

## step chunk
title: Cut documents into chunks
kind: code
lang: javascript
check: script
minutes: 10

### concept
You don't embed a whole handbook as one vector: 40 topics in one vector point nowhere, and the whole text wouldn't fit into the prompt. So you cut documents into **chunks** and embed those.

Size is a trade:

- **too small**: a chunk "The link works for 60 minutes." finds nothing, because nobody knows which link;
- **too big**: the vector gets vague, and you pay for a lot of text that has nothing to do with the question.

A few hundred tokens is a usual start. Then **measure** (lesson 11) instead of believing a number from a blog.

What matters more than the exact size:

- **Cut where the author cut**: at headings and paragraphs, not every 1,000 characters in the middle of a sentence.
- **Overlap** a little when a section has to be split, so that a thought across the border is complete in one of them.
- **Carry the context along.** Put the document's title and the heading at the top of each chunk's text. That fixes "which link?" for the search **and** for the model.
- **Keep metadata**: the document's id for the citation, and who may see it. Without the owner on every chunk you can't filter by it later.

### interview
I split at the document's own structure, headings and paragraphs, up to a few hundred tokens, with a small overlap when a section is split. Each chunk gets the title and heading in its text, because a chunk has to make sense alone, and metadata for the source and the access rights. The size is a parameter that I tune with a retrieval test set.

### task
Write `chunkDocument(doc, { maxTokens, count })`. A `doc` is `{ id, title, tenantId, audience, text }` with Markdown text. Two helpers are given: `sectionsOf(text)` returns `[{ heading, body }]`, with `heading: null` for the text before the first `##`; `sentencesOf(body)` returns its sentences.

- Cut each section into chunks of whole sentences. A chunk never has sentences of two sections.
- A chunk's `text` is a first line, then a line break, then its sentences joined with a space. The first line is `Title > Heading`, or only the title when the heading is `null`.
- `count(text) ≤ maxTokens` for the whole text, with the first line. Put in as many sentences as fit.
- When a section needs several chunks, each following one **begins with the last sentence of the one before**. If that leaves no room for the next sentence, leave the repeated one out.
- Return `[{ id, docId, title, heading, tenantId, audience, text }]`. The `id` is `<doc.id>#0`, `<doc.id>#1` and so on.

No single sentence in the checks is longer than the limit.

### hints
1. Think of one open chunk: a list of sentences. For each new sentence, ask whether the text would still fit with it. If not, close the chunk and open a new one.
2. What is in the new one? First try the last sentence of the old one together with the new sentence. If they don't fit together, only the new one.
3. A chunk that has only the repeated sentence is not worth keeping. If you always open a new one with the next sentence in it, that can't happen.

## step sync
title: When a document changes
kind: code
lang: javascript
check: script
minutes: 9

### concept
Documents change. The import runs every night, and three things go wrong in a simple version:

- it embeds **everything** again, although two sentences changed. That costs money and hours;
- it adds the new chunks and **forgets the old ones**. The search then finds last year's price, and the model quotes it with a citation;
- it deletes first and writes afterwards. When the embedding call fails in between, the document is gone.

The way out is a **hash** of each chunk's text, stored in its row. Same hash, same vector: take the old one. The rest of the row, such as who may see it, is written again in any case. A document that became staff-only must not stay public because its **text** is unchanged.

The order is: embed what is new, write the rows, and only then remove what is left over. With PostgreSQL and pgvector you can do the last two in one transaction, which is a good reason to keep vectors beside your data.

### interview
I store a content hash per chunk, so a re-import only embeds what changed. Chunks that no longer exist are deleted, because stale chunks give wrong answers with a convincing source. Metadata like access rights is always updated, even when the text is the same. I embed first and change the index last, so a failed call leaves the old version searchable.

### task
Write `syncDocument({ llm, store }, docId, chunks)`. `chunks` are the document's chunks as they are now, `{ id, docId, text, … }`. The list is empty when the document was deleted.

- `store.list({ docId })` returns the rows from last time. A row is a chunk with a `vector` and a `hash`.
- Embed only texts whose hash is in none of the old rows of this document. `llm.embed(texts)` takes at most **100** texts per call and returns one vector per text.
- `store.upsert(rows)`: write **all** current chunks with everything they have, plus `vector` and `hash`.
- Then `store.remove(ids)`: the old rows whose id no longer exists.
- If embedding fails, the error goes through and the store is unchanged.
- Return `{ embedded, removed }`, two numbers.

### hints
1. A Map from hash to vector, made from the old rows, answers "do I have this text already?" A chunk that only moved, with a new number, is found as well.
2. When nothing is new, there should be no call at all. Think about what your batches look like for an empty list.
3. Read, embed, write, remove, in that order. Only the last two change anything.
