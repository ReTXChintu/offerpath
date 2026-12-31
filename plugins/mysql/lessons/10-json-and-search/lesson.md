---
id: json-and-search
title: JSON columns and full-text search
order: 10
minutes: 18
interviewWeight: 2
topics: [mysql, json, generated column, virtual column, multi-valued index, full-text search]
---

## step generated-column
title: An index on a value inside JSON
kind: code
lang: mysql
check: script
minutes: 8

### concept
MySQL's `JSON` type checks the text and stores it in a binary form, like PostgreSQL's `jsonb`. Reading a value:

```sql
SELECT payload->'$.plan'  FROM signups;    -- "pro"   (JSON, with quotes)
SELECT payload->>'$.plan' FROM signups;    -- pro     (text)
```

You **can't index a JSON column directly**, and there is no GIN index. Instead you index single values out of it, through a **generated column**: a column that MySQL computes from others.

```sql
ALTER TABLE signups
  ADD COLUMN plan VARCHAR(20) GENERATED ALWAYS AS (payload->>'$.plan') VIRTUAL,
  ADD INDEX idx_plan (plan);
```

- `VIRTUAL` (the default) is computed when read and takes no room in the table; `STORED` is written with the row. An index on a virtual column does store the values.
- You can't write to it. It always follows the JSON.
- For arrays there is the **multi-valued index** (8.0.17): `INDEX ((CAST(payload->'$.tags' AS CHAR(20) ARRAY)))`, used by `MEMBER OF` and `JSON_CONTAINS`.

If most queries need a field, it should probably be a normal column. JSON is for the parts that differ from row to row.

### interview
MySQL can't index a JSON column as a whole, and it has no GIN index like Postgres's jsonb. I extract the field into a generated column, usually virtual, and index that; for arrays there are multi-valued indexes. If a field is used in most queries, I make it a real column.

### task
`events (id, payload, created_at)` has 6,000 rows with payloads like `{"type": "click", "userId": 42, "page": "/home"}`. Finding one user's events reads them all.

1. Add a column `user_id` that MySQL itself always keeps equal to `userId` in the payload, and an index on it.
2. End with a `SELECT` of the `id`s of user 42's events, which uses that index.

Some events have no `userId`.

### hints
1. The column is not filled by an update: its definition says how to compute it from the payload.
2. Use the operator that gives plain text without quotes, and a whole-number type for the column.
3. In the final query, compare the new column and not the JSON expression.

## step fulltext
title: Searching words with MATCH … AGAINST
kind: code
lang: mysql
check: script
minutes: 6

### concept
`LIKE '%word%'` can't use a normal index (an index is sorted by the beginning of the text), and it finds parts of words. A **FULLTEXT** index stores which rows contain which words:

```sql
CREATE FULLTEXT INDEX ft_name ON products (name);
SELECT name FROM products WHERE MATCH (name) AGAINST ('compact audio');
```

- **Natural language mode**, the default: rows with any of the words, best match first.
- **Boolean mode**: `AGAINST ('+audio -mini' IN BOOLEAN MODE)`. `+` must be there, `-` must not, `wear*` matches a beginning, `"smart pro"` an exact phrase.
- `MATCH` must name **exactly the columns of one full-text index**, all of them.
- There is no stemming: *index* doesn't find *indexes*. PostgreSQL's `tsvector` does that with a language configuration.

It is good enough for a search box in a back office. For typo tolerance, ranking you can tune, or filters with counts, use a search engine.

### interview
LIKE with a leading wildcard scans the table, so for word search I create a FULLTEXT index and use MATCH … AGAINST. Boolean mode lets me require or exclude words. The column list in MATCH has to be the same as in the index. For typo tolerance or serious ranking I would use Elasticsearch, OpenSearch or a similar engine.

### task
The help centre searches `articles (id, title, body)` with `LIKE`. Change it to a full-text search:

1. add the index for searching `title` and `body` together;
2. end with a `SELECT` of `id` and `title` of the articles that contain the word **index** and do **not** contain the word **postgres**.

The old query also finds "reindexing", which is wrong.

### hints
1. One full-text index can hold both columns, and the search then has to name both, too.
2. One of the two search modes has a sign for a word that must be there, and a sign for a word that must not.

## step short-words
title: The word that is never found
kind: predict
lang: mysql
minutes: 4
answer: 1

### concept
A full-text index doesn't contain every word. Two filters decide:

- **Word length**: InnoDB skips words shorter than `innodb_ft_min_token_size`, which is **3** by default.
- **Stopwords**: a short list of common words (`the`, `how`, `what`, `about` …) is left out.

Both are read when the index is **built**. After changing them you restart the server and build the index again.

Languages without spaces between words, such as Chinese or Japanese, need the `ngram` parser.

### interview
If a full-text search misses an obvious word, I check two things: the minimum word length, three letters for InnoDB by default, and the stopword list. Both apply when the index is built, so after changing them I rebuild the index.

### task
An article has the title `Go for Node developers`, and there is a full-text index on `title`. On a server with default settings:

```sql
SELECT id FROM articles WHERE MATCH (title) AGAINST ('go');
```

The result is empty. Why?

### choices
1. Full-text search respects case, and the title has a capital `G`
2. `go` has two letters, and words under three letters are not in the index
3. `MATCH` needs `IN BOOLEAN MODE` to find a single word
4. The word is at the start of the title, and the index skips the first word

### why
With `innodb_ft_min_token_size` at 3, `go` never gets into the index, in any mode. The search for `node` finds the article, whatever the case.
