---
id: relevance
title: Relevance
order: 5
minutes: 25
interviewWeight: 3
topics: [elasticsearch, bm25, relevance, boosting, function_score, explain]
---

## step bm25
title: Where a score comes from
kind: code
lang: javascript
check: script
minutes: 8

### concept
Each hit has a `_score`. For one word in one field it is **BM25**, and it has three ideas:

1. **Rare words count more.** That is the *inverse document frequency*. With `n` documents that have the word, out of `N`:

   `idf = ln(1 + (N − n + 0.5) / (n + 0.5))`

2. **More is better, but less and less.** The second "mouse" in a text helps, the tenth hardly does. The *term frequency* part never reaches 1, so repeating a word doesn't pay.
3. **Short fields count more.** "Mouse" in a name of two words says more than in a text of two hundred.

Ideas 2 and 3 are one formula, with `k1 = 1.2` (how fast more stops helping) and `b = 0.75` (how much the length matters):

`tf = freq / (freq + k1 × (1 − b + b × length / averageLength))`

The score is `2.2 × idf × tf`; 2.2 is `k1 + 1`. For several words, the scores are added.

Scores are only good for comparing hits of **one** query. A score of 8 is not "80 %", and the same document has another score tomorrow when other documents were added.

### interview
Elasticsearch scores with BM25. Rare terms weigh more than common ones, repeating a term helps less and less, and a match in a short field counts more than in a long one. The score for several terms is the sum. It is only meaningful inside one query, so I don't use a fixed threshold like "above 5 is good".

### task
Write the formula in JavaScript.

- `idf(n, N)`: how much a word counts when `n` of `N` documents have it.
- `bm25({ freq, length, averageLength, n, N })`: the score of one word in one field.

The checks compare your numbers with the scores of the server, for real products.

### hints
1. The logarithm is the natural one, and JavaScript's function for it is called exactly "log".
2. Write the part under the fraction bar in tf as a value of its own. Most mistakes come from missing brackets there.
3. Test with the simplest case: when the length is the average length, the whole bracket is exactly 1.

## step stuffing
title: Mouse mouse mouse
kind: predict
minutes: 4
answer: 1

### concept
When the order of hits is a surprise, don't guess. `explain: true` in a search, or the explain API for one document, shows the arithmetic:

```
1.33  weight(name:keyboard) result of:
  2.2    boost
  1.16   idf      n = 2 documents have it, N = 7 in total
  0.52   tf       freq = 1, length = 2, average length = 2.86
```

Read it from the top and look for the line that differs between two documents. Mostly it is the field length, or a match in a field you didn't think of.

Two more reasons for odd scores:

- **Shards.** Each shard computes the idf from its own documents. With little data, the same text has different scores on two shards. (`search_type=dfs_query_then_fetch` asks all shards first; with much data it isn't needed.)
- **Deleted documents** still count in the statistics until Lucene merges their segment away.

### interview
I use the explain API. It shows idf, term frequency and field length for every part of the score, so I can compare two hits line by line. Typical findings are a short field that wins, a match in an unexpected field, or different statistics on small shards.

### task
A seller wants to be on top and names a product "Mouse mouse mouse mouse mouse mouse" (the word six times). Another product is just called "Mouse". These are the only two products in the index.

How does a search for "mouse" score them?

### choices
1. The stuffed name scores about six times as high.
2. The stuffed name scores a little higher, by about a fifth.
3. Both score the same: the field length cancels the repetition out completely.
4. The stuffed name scores lower, because BM25 punishes long fields.

### why
The saturation takes care of it. With six times the word, tf is 0.77; with the word once in a one-word name, it is 0.64. The idf is the same for both. So the trick brings about 19 %, not 500 %.

It still wins, though. If sellers write the names, remove duplicates with the token filter `unique`, or switch the length rule off by setting `norms: false` and look at the ranking again. And let other signals count, such as sales; that is what the step after next is about.

## step boosts
title: The name counts more
kind: code
lang: javascript
check: script
minutes: 6

### concept
Search for "cable" in this shop, over `name` and `description`, and the first hit is a pair of headphones: "Clear sound, a long cable and no battery". For BM25 that is right, because few *descriptions* mention a cable, so the word is rare there and counts a lot. For a customer it is wrong.

You know something that BM25 doesn't: a word in the name says more. A **boost** says so: `name^3` multiplies the score of the field by 3.

`multi_match` with `best_fields` then takes the **best** field and ignores the others. With `tie_breaker: 0.3`, the other fields count for 30 %, so a product that fits in both wins against one that fits only in the name.

How do you find the number 3? By measuring. Collect real searches with the results people wanted, and compare the order before and after each change. A boost that repairs one search often breaks another.

### interview
I boost the fields that say more about a document, such as the title, and give the rest a small share with a tie breaker. I don't tune by feeling: I keep a list of real queries with judged results and compare a metric like nDCG or precision at ten before and after a change, and then look at clicks in an A/B test.

### task
Repair `search(client, text)`. It returns an array of `sku`s, best first, and searches `name` and `description`.

- Products with the word in the **name** come before products that only have it in the description.
- When two products fit equally well by name, the one that **also** has the word in the description comes first.

### hints
1. The field list can carry a weight for each field, with a special sign.
2. Two products with the same name have the same best field. Something has to give the second-best field a small say.

## step popular
title: Popular and new, but still relevant
kind: code
lang: javascript
check: script
minutes: 7

### concept
Two lamps fit "desk lamp" equally well. The one that sold 900 times should come first. `function_score` changes the score of a query with values from the document:

```js
function_score: {
  query: { match: { name: text } },
  functions: [
    { field_value_factor: { field: 'sold', modifier: 'log1p' } },
    { gauss: { released: { origin: 'now', scale: '30d' } } },
  ],
  score_mode: 'multiply', // how the functions are put together
  boost_mode: 'multiply', // how they meet the score of the query
}
```

- **Numbers need a brake.** 900 sales are not 900 times better than one. `log1p` is the logarithm of 1 + value: 9 → 1, 99 → 2, 999 → 3.
- **Zero is a trap.** `log1p` of 0 is 0, and a score multiplied by 0 is 0: a new product is at the very bottom, whatever its name. Use `ln2p`, or **add** instead of multiplying.
- **Decay functions** (`gauss`, `exp`, `linear`) go down with the distance from `origin`: 1 at the origin, 0.5 at the distance `scale`, towards 0 beyond. For dates, prices and places.
- `filter` and `weight` give a fixed factor to documents that fit a condition.

### interview
I combine text relevance with business signals in a function_score query: a logarithm of the popularity, so that bestsellers don't drown everything else, and a decay function for freshness. I watch the zero case, because multiplying by log of zero sales removes new products. Text relevance stays the main factor.

### task
Write `search(client, text, today)` for the index `products`: an array of `sku`s, best first. `today` is a date such as `'2026-07-01'`. The `name` must have at least one of the words.

- With names that fit equally well, the product that **sold** more comes first.
- With equal names and sales, the one **released** more recently comes first.
- A product that was **never sold** is judged by its name like the others. It must not fall to the bottom.
- A bestseller that fits only one of two words stays **behind** a product that fits both.

### hints
1. Raw sales figures are far bigger than text scores. Which modifier turns 50,000 into a small number, and what does it make of 0?
2. Adding the signals to the text score is easier to control than multiplying. Check how large each signal can get, compared with the score of a word.
3. The date needs a reference point, and it is given to you. An old product should lose the bonus, not its place in the list.
