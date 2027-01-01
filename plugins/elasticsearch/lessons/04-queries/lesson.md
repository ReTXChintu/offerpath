---
id: queries
title: The query language
order: 4
minutes: 27
interviewWeight: 3
topics: [elasticsearch, query dsl, match, term, bool query, fuzziness]
---

## step term-on-text
title: The search that finds nothing
kind: code
lang: javascript
check: script
minutes: 6

### concept
Two kinds of queries, for two kinds of fields:

- **`match`** is for `text`. The search text is analysed like the field, then the terms are looked up.
- **`term`** is for everything exact: keywords, numbers, booleans, dates. The value is taken **as it is**. `terms` takes a list and finds documents with any of the values.

Now the classic bug:

```js
query: { term: { name: 'Wireless' } } // 0 hits
```

The index holds the term `wireless`, because `name` was analysed. `term` looks for `Wireless` with a capital W. That term doesn't exist, and there is no error message: a wrong query is just an empty list.

The mirror image: `match` on a keyword field looks for the whole text as one value.

And a field that doesn't exist is no error either. `brand.keyword` only exists where dynamic mapping made it.

### interview
Match analyses the search text and is for text fields; term compares exactly and is for keywords, numbers and dates. A term query on a text field usually finds nothing, because the index has the analysed, lower-case words. If a query returns zero hits without an error, I check the mapping and run the text through the analyze API.

### task
A colleague wrote three functions, and all of them find nothing. Repair them. They search the index `products`; its mapping has `name` as `text`, and `brand` and `tags` as `keyword`. Each returns an array of `sku`s.

- `findByName(client, text)`: products with at least one of the words in the name.
- `findByBrand(client, brand)`: products of exactly this brand.
- `findByTags(client, tags)`: products that have at least one of the tags in the array.

### hints
1. Write down for each field whether its value was cut into words. That decides the kind of query.
2. One of the three asks for a field that isn't in this mapping. Elasticsearch doesn't complain about that.
3. For the tags, don't glue the list together into one text. There is a query that takes an array.

## step all-the-words
title: All the words, in any field
kind: code
lang: javascript
check: script
minutes: 6

### concept
By default, `match` wants **one** of the words: "wireless mouse" also finds every wireless keyboard. The best hits are on top, but the list is long. You can ask for more:

- `operator: 'and'`: all words;
- `minimum_should_match: '75%'`, or `'2<-1'`: up to 2 words all of them, with more words one may be missing. That is a friendly rule for long searches.

Several fields at once: **`multi_match`**. Its `type` decides what "all words" means:

| type | How it works |
|---|---|
| `best_fields` (default) | each field on its own, the best one counts. With `and`, **one field** must hold all the words |
| `most_fields` | each field on its own, scores are added; for one text analysed in several ways |
| `cross_fields` | the fields together are one big field: each word may be in another one |

`cross_fields` is right for a name and a description, or for a first and a last name. All the fields need the **same analyser**, otherwise they are treated in separate groups. `combined_fields` is a newer query for the same case.

### interview
Match uses OR by default, which is good for recall but noisy. I use the AND operator or minimum_should_match to ask for more words. When the words may be spread over several fields, like "wireless" in the name and "pocket" in the description, best_fields with AND fails, because one field would have to contain them all. Then I use cross_fields or combined_fields, and make sure the fields share an analyser.

### task
Write `search(client, text)` for the index `products`. It returns an array of `sku`s, best first.

- The words may be in `name` or in `description`, and some in the one and some in the other. Both use the `english` analyser here.
- With one or two words, **all** of them must be found. With three or more, **one** may be missing.

### hints
1. Try "wireless pocket" in your head: the first word is only in the name, the second only in the description. Which type of multi_match allows that?
2. The rule about missing words fits into one short expression: a number, a comparison sign, and what to do above it.

## step filters
title: Filter or must?
kind: code
lang: javascript
check: script
minutes: 6

### concept
`bool` combines queries. It has four lists:

| | Must it fit? | Counts for the score? |
|---|---|---|
| `must` | yes | yes |
| `filter` | yes | **no** |
| `should` | optional (see the next step) | yes |
| `must_not` | must not | no |

"Price below 50" is a yes or no question. It says nothing about how *well* a product fits the words, so it belongs in `filter`. Two gains:

- **Ranking**: only the words decide the order. With filters in `must`, each of them adds to the score.
- **Speed**: Elasticsearch skips the scoring and can keep the result of a filter in a cache for the next search.

`range` has `gt`, `gte`, `lt` and `lte`. For dates it also knows `now-7d/d`: seven days ago, rounded down to the day. Rounded values can be cached; plain `now` changes every millisecond.

### interview
Must and filter both require a match, but only must counts for the score. Everything that is a yes or no question, like brand, price or stock, goes into filter: it doesn't disturb the ranking, needs no scoring, and can be cached. The user's words go into must.

### task
Write `search(client, { text, brand, maxPrice, inStock })` for the index `products`. It returns an array of `{ sku, score }`, best first, at most 20.

- `text`: at least one of its words is in the `name`. Without a text, all products fit.
- `brand`: exactly this brand. `maxPrice`: this price or less. `inStock: true`: `stock` is above 0. Each of them may be missing, and then it doesn't limit anything.
- The filters never change the **score** of a product.

### hints
1. Build the list of filters step by step: start with an empty array and add one only when its option was given.
2. Be careful with the test "was it given": a maximum price of 0 is a value, too.
3. Without a text there is still a query that fits everything.

## step should-trap
title: The should that does nothing
kind: predict
minutes: 4
answer: 2

### concept
`should` means "nice to have". How nice depends on the neighbours:

- In a `bool` with **only** `should`, at least one clause must fit. Otherwise everything would be found.
- As soon as there is a `must` or a `filter`, **none** of them has to fit. They only raise the score.

If you want "one of these, and the filters too", say it: `minimum_should_match: 1`.

This surprises people when they add a filter to a query that worked.

### interview
A should clause is optional as soon as the bool query also has a must or a filter; then it only adds to the score. If at least one should has to match, I set minimum_should_match to 1 explicitly, so nobody breaks the query later by adding a filter.

### task
This query found 9 products that are either by Keyra or have "mouse" in the name:

```js
bool: {
  should: [
    { term: { brand: 'Keyra' } },
    { match: { name: 'mouse' } },
  ],
}
```

Then somebody adds `filter: [{ range: { stock: { gt: 0 } } }]`. What does the query find now?

### choices
1. Those of the 9 products that are in stock.
2. Nothing, because a filter sets all scores to 0.
3. All products in stock, with the Keyra products and the mice at the top.
4. An error: `should` and `filter` can't be used together.

### why
With the filter there, both `should` clauses are optional. Every product in stock is a hit; most of them have a score of 0. The products that fit the `should` have a higher score and come first, so the first page looks right, and the bug is only visible in the number of hits.

`minimum_should_match: 1` brings back the old meaning.

## step typos
title: Typos and phrases
kind: code
lang: javascript
check: script
minutes: 5

### concept
**Typos.** `fuzziness` allows a few edits: a letter changed, missing, extra, or two neighbours swapped. `'AUTO'` is the sensible value: 0 edits for 1–2 letters, 1 for 3–5, 2 from 6 on. So "usb" allows one typo, and "keybord" finds "keyboard".

Fuzzy matches score a little lower than exact ones, but a rare word can still end up on top. `prefix_length: 1` keeps the first letter fixed: most typos are later in the word, and far fewer words have to be compared.

**Phrases.** `match_phrase` wants the words next to each other and in this order; `slop: 2` allows some distance. It needs the **positions** that the index stores for text fields.

**Together**: `must` decides what is found, `should` what comes first. A common recipe is a forgiving `match` in `must`, and the same text as a phrase, or without fuzziness, in `should`. Those who typed it correctly get the exact hits on top.

### interview
For typo tolerance I use a match query with fuzziness AUTO and a prefix length of one, so short words stay strict and it stays fast. To keep exact results on top, I add the same text as a phrase, or without fuzziness, in a should clause. The must part decides what is found, the should part improves the order.

### task
Write `search(client, text)` for the index `products`: an array of `sku`s, best first.

- **All** words must be in the `name`, but typos are forgiven (`wireles keybord` finds the wireless keyboards).
- Products with the words as an exact **phrase** in the name come before all others.

### hints
1. Split the two wishes: one of them decides who is in the list, the other one only who is at the top.
2. The automatic setting for typos depends on the length of each word. You don't need to choose a number.
3. If the phrase doesn't win clearly enough, its clause can be given more weight.
