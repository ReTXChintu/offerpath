---
id: inverted-index
title: What a search engine does
order: 1
minutes: 12
interviewWeight: 3
topics: [elasticsearch, inverted index, full-text search, lucene]
---

## concept
**What runs here.** Real Elasticsearch needs Java, about a gigabyte of memory and a download of more than 600 MB. This lab uses something smaller, and you should know what is real:

- **Real:** `@elastic/elasticsearch`, the official client for Node. The requests you write are the ones you would write at work.
- **A model:** the server that answers. It was written for this lab after Elasticsearch 9.6 and compared with the real one on hundreds of requests: the analysers, the scores, the aggregations and the error messages are the same there.
- **Simplified:** one node, so nothing is copied or moved; segments are never merged in the background; vector search is exact, not approximate; distinct counts are exact. What the model doesn't know, it refuses with a clear sentence. It never guesses.

So afterwards you can say that you practised the API, relevance and index design. It is no experience of running a cluster, and you should say that too when somebody asks.

## step build-index
title: Build an inverted index by hand
kind: code
lang: javascript
check: script
minutes: 7

### concept
A database table answers "what is in row 7?". A search engine must answer the opposite question: "which documents contain *keyboard*?" So it stores the data turned around, like the index at the back of a book:

```
keyboard  →  1, 3
wireless  →  1, 2
mouse     →  2
```

That is an **inverted index**: from each word (a **term**) to the list of documents that contain it (its **postings**). To find documents with two words, take both lists and keep what is in both. No document is read for that.

Two things follow:

- Text is cut into terms **when it is stored**. The search text goes through the same steps, otherwise the terms don't meet. This is called **analysis** (lesson 3).
- Finding whole terms is fast. Finding the letters `board` in the middle of a term is not: the list is sorted by the beginning of words.

Elasticsearch is a server around **Lucene**, a Java library that keeps exactly such indexes, in files called **segments** that never change once they are written.

### interview
A search engine keeps an inverted index: for each term, the list of documents that contain it, often with how many times and at which positions. Text is analysed into terms when it is indexed, and the query is analysed the same way. Searching is then looking up a few terms and combining their lists, instead of reading every document.

### task
Write a tiny search engine in plain JavaScript.

- `tokenize(text)` returns the words of a text: lower case, cut at everything that is not a letter or a digit, no empty words. `'USB-C cable!'` becomes `['usb', 'c', 'cable']`.
- `buildIndex(docs)` takes `[{ id, text }]` and returns a `Map` from each term to a `Map` of document id to **how often** the term is in it.
- `search(index, query)` returns the ids of the documents that contain **all** words of the query, in the order in which they were added. An empty query, or a word nobody uses, finds nothing.

`search` gets only the index, not the documents.

### hints
1. Write the tokenizer first and use it in both other functions. If the search text took another path than the documents, upper case or a comma would already make you find nothing.
2. For the index, go through the words of each document and look up the word's own map. Create it when it is new, then raise this document's count.
3. For the search, take the postings of the first word and keep only the ids that are in the postings of every other word. Decide early what happens when there are no words.

## step like-or-search
title: When is LIKE enough?
kind: predict
minutes: 5
answer: 1

### concept
You don't need Elasticsearch for every search box. In order of effort:

| Tool | Good for | Ends where |
|---|---|---|
| `LIKE 'abc%'` with an index | the beginning of a value | the middle of a text |
| `ILIKE '%abc%'` with `pg_trgm` | parts of names, small typos | ranking, word forms |
| Full-text search in PostgreSQL (`tsvector`, GIN) | word forms, simple ranking, **in the same transaction as your data** | typo tolerance, facets over many rows, fine control of ranking |
| MongoDB Atlas Search | the same Lucene features next to your collections | only in Atlas |
| Elasticsearch, OpenSearch | ranking, typos, synonyms, autocomplete, facets, very much text, logs | it is a **second system**: it must be fed, and it is always a little behind |

The price is the last line. A search index is a **copy**. Somebody has to keep it in step with the database (lesson 10), run it, and rebuild it when its design changes (lesson 11).

Elasticsearch is no replacement for your main database: no transactions over several documents, no foreign keys, and joins only in a very limited form.

### interview
I start with what the database can do. PostgreSQL full-text search with a GIN index covers many apps, and it is always consistent with the data. I add a search engine when the product needs good ranking, typo tolerance, synonyms or facets over a lot of documents. Then I treat it as a copy that can be rebuilt at any time, and the database stays the source of truth.

### task
An internal tool has 20,000 customers in PostgreSQL. The team wants one search box that finds a customer by a part of the name or email, also right after the customer was created. Somebody suggests Elasticsearch.

What is the best answer?

### choices
1. Yes: `ILIKE '%…%'` reads the whole table, and that never works in production.
2. Not yet: a trigram index (`pg_trgm`) makes this fast, and a new customer is found at once.
3. Yes, and move the customers there completely, so there is only one system.
4. Load all customers into the browser and filter there.

### why
20,000 short values are little data. A trigram index supports `ILIKE '%part%'`, and there is nothing to keep in step: the customer is found as soon as the transaction is committed.

Elasticsearch would find a new customer only after the next refresh (about a second), after somebody has copied it there. That is a good trade for a shop with a million products and ranking. Here it is only more work. Answer 3 gives up transactions and constraints for data that needs them.
