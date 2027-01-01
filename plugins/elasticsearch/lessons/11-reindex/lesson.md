---
id: reindex
title: Changing the design without downtime
order: 11
minutes: 17
interviewWeight: 3
topics: [elasticsearch, reindex, aliases, zero downtime]
---

## step what-needs-it
title: Which change needs a new index?
kind: predict
minutes: 5
answer: 2

### concept
A segment is never changed once it is written. So everything that decides **how existing documents were indexed** is fixed:

| Possible at any time | Needs a new index |
|---|---|
| add a field, add a multi-field | change the type of a field |
| change `search_analyzer` | change `analyzer` |
| more or fewer **replicas** | another number of primary **shards** |
| `refresh_interval` | rename a field |

A new field or multi-field starts **empty**: old documents get it only when they are indexed again. `_update_by_query` without a change does that in place.

For the right column there is one way: make a new index with the new design, copy the documents, switch over. The copy comes from `_reindex` (inside Elasticsearch, from `_source`) or from the database, which is slower but also repairs differences.

### interview
Segments are immutable, so a field's type and index analyser, and the number of primary shards, can't change. For those I create a new index and reindex. Adding fields, changing the search analyser and the number of replicas works on a live index. After adding a multi-field I run update by query, so that old documents have it too.

### task
The index `products` has 2 million documents. Which wish needs a new index?

### choices
1. Sort by name: add a `keyword` sub-field `name.raw`.
2. Three replicas instead of one before the sales season.
3. Find "keyboards" with "keyboard": use the `english` analyser for `name` instead of `standard`.
4. New synonyms in the analyser that is only used for searching.

### why
The index holds the term `keyboards`, as it was written. If only the search text were stemmed, "keyboard" would still not meet "keyboards". All names have to be analysed again.

The way around it: add a multi-field `name.english` with the new analyser and run `_update_by_query`. That is no new index, but it writes all 2 million documents again too.

Number 1 is an addition, followed by an update by query. Number 2 is a setting that can change at any time. Number 4 touches nothing that is stored; the index only has to be closed and opened for a moment, or use a synonym set.

## step alias-swap
title: Switch over with an alias
kind: code
lang: javascript
check: script
minutes: 12

### concept
The application should never know the real name of an index. It uses an **alias**, a second name that can point to another index at any time:

```
products  →  products-v1        before
products  →  products-v2        after
```

The switch is **one** request with two actions. Elasticsearch does both or none, so there is no moment without an index, and no moment with both:

```js
await client.indices.updateAliases({
  actions: [
    { remove: { index: 'products-v1', alias: 'products' } },
    { add: { index: 'products-v2', alias: 'products' } },
  ],
});
```

Between copying and switching, **check**: is the number of documents the same, do a few important searches work? Remember that a count is a search: refresh first.

Keep the old index for a few days. Going back is then the same request the other way round.

What about changes that arrive **while** the copy runs? That is a task of its own. It comes at the end of the project.

### interview
The application only knows an alias. For a breaking change I create a new index, copy with the reindex API, compare counts and test queries, and then move the alias in a single updateAliases call, which is atomic. The old index stays for a while as a way back. Changes that come in during the copy need a second pass or a double write.

### task
Write `migrate(client, { target, settings, mappings })`. The alias is `products` and points to exactly one index.

- Create the index `target` and copy everything into it.
- Only when **all** documents have arrived: move the alias, in one step. Searches through the alias must work at every moment.
- If anything goes wrong before the switch, **delete** the new index, leave the alias alone, and throw.
- Return the name of the old index. It is not deleted.

### hints
1. You have to find out which index is behind the alias. There is a request for it, and its answer has the index names as keys.
2. The copy can end with an error, but it can also end early or leave something out. Compare two numbers before you trust it, and think about when a new document can be counted.
3. Removing and adding in two requests leaves a gap. Put both into one list.
