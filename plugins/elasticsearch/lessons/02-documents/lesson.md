---
id: documents
title: Documents, indices and mappings
order: 2
minutes: 17
interviewWeight: 3
topics: [elasticsearch, mapping, text vs keyword, dynamic mapping, multi-fields]
---

## step save-and-read
title: Save a document and read it back
kind: code
lang: javascript
check: script
minutes: 5

### concept
An **index** holds **documents**: JSON objects, each with an `_id`. If you know MongoDB: an index is roughly a collection, and there is no separate table for anything nested.

```js
await client.index({ index: 'products', id: 'kb-01', document: { name: 'Keyboard' } });
const res = await client.get({ index: 'products', id: 'kb-01' });
res._source; // the JSON you stored
res._version; // goes up with every write
```

`index` means "save": it creates the document or **replaces it completely**. To change single fields, use `update` with a partial `doc`. Under the hood, that also writes a whole new document, because segments never change. `create` refuses to overwrite.

Use the id of your database row as `_id`. Then saving twice is harmless, and you find the document again without a search. Without an id, Elasticsearch makes one up, and a repeated request makes a second copy.

The client **throws** for every error status, also for a plain 404. The error is a `ResponseError` with `statusCode` and `meta.body`.

### interview
I give each document the id of the row in my main database, so indexing is an upsert and can be repeated safely. Index replaces the whole document, update merges a partial one, and both write a new version internally, because Lucene's segments are immutable. In the Node client, a missing document is an exception with status 404, so I handle that case on purpose.

### task
Write the three functions of a product store. The index is `products`, and the `_id` is the product's `sku`.

- `saveProduct(client, product)` stores the whole product and returns `'created'` or `'updated'`, as Elasticsearch says it.
- `getProduct(client, sku)` returns the product, or `null` when there is none. Any **other** error must still be thrown.
- `setPrice(client, sku, price)` changes only the price. The other fields stay as they are.

### hints
1. The answer to an index request has a field that says what happened. You don't have to find out yourself whether the document was there before.
2. Catch the error of the read, and look at its status code. Only one status means "not there"; everything else goes on to the caller.
3. For the price there is an API that takes a partial document. Reading the product, changing it and saving it would also work, until two people do it at the same time.

## step mapping
title: text or keyword?
kind: code
lang: javascript
check: script
minutes: 7

### concept
The **mapping** is the schema: which fields there are and how each one is indexed. Two types for strings matter most:

| | `text` | `keyword` |
|---|---|---|
| Stored as | the words, after analysis: `wireless`, `mouse` | the whole value as one term: `Wireless mouse` |
| For | searching with `match` | filtering, sorting, facets, ids, enums |
| Can't | sort, aggregate | find single words |

Often you need both. A **multi-field** indexes the same value twice:

```js
name: { type: 'text', fields: { raw: { type: 'keyword' } } }
// search in name, sort by name.raw
```

Numbers: `integer`, `long`, `double`, and `scaled_float` with a `scaling_factor` of 100 for prices. An order number or a postcode is **not** a number: nobody adds postcodes, so make it a `keyword`. Dates: `date`, in ISO format.

A mapping can only **grow**. You can add a field, but never change the type of one that exists, because everything already stored was indexed the old way. `dynamic: 'strict'` refuses documents with unknown fields, so a typo in a field name is an error and not a new field.

### interview
Text is analysed into words for full-text search. Keyword keeps the exact value for filters, sorting and aggregations. When I need both I use a multi-field. Identifiers are keywords even if they look like numbers. I write the mapping myself and set dynamic to strict, because a field that exists can't change its type; that needs a new index and a reindex.

### task
Write `createProducts(client)`. It creates the index `products` with a mapping for documents like this one:

```js
{ sku: 'kb-01', name: 'Mechanical keyboard', brand: 'Keyra', postcode: '01067', description: 'A quiet …', price: 89.9, stock: 12, released: '2026-01-15', active: true }
```

- People search for words in `name` and `description`.
- The list can be sorted by name. The field for that is `name.raw`.
- `sku`, `brand` and `postcode` are filters: the exact value counts.
- `price` must be able to hold cents, `stock` is a whole number, `released` a date and `active` a boolean.
- A document with a field that is not in the mapping is refused.

### hints
1. For each string ask one question: does anybody search for a *word* inside it? If not, it is a value, not a text.
2. Sorting by name needs the whole name as one value, but searching needs its words. One property can have a second way of being indexed underneath it.
3. The switch against unknown fields sits in the mapping next to the properties, not inside one of them.

## step dynamic-trap
title: The first document decides
kind: predict
minutes: 5
answer: 2

### concept
Without a mapping, Elasticsearch guesses: this is **dynamic mapping**. The **first** value of a field decides its type for good.

| First value | Type |
|---|---|
| `5` | `long` |
| `5.5` | `float` |
| `true` | `boolean` |
| `"2026-01-15"` | `date` |
| any other string | `text` with a sub-field `.keyword` |

That is handy on a laptop and dangerous in production:

- `"42"` is a string, so it becomes `text`. But `42` after it is fine, and the other way round `"42"` in a `long` field is converted.
- A field `comment` whose first value happens to be `"2026-01-15"` becomes a `date`, and the next comment is refused.
- Each new key makes a new field. Objects with user data as **keys** (`{ "user-1": …, "user-2": … }`) end in a **mapping explosion**; there is a limit of 1,000 fields per index.

### interview
Dynamic mapping takes the type from the first document it sees, and the type can't be changed later. So one odd first value can make later documents fail. In production I define the mapping up front and set dynamic to strict, or to false when unknown fields should be kept but not indexed.

### task
The index `readings` has no mapping. These documents are indexed one after another:

```js
1: { room: 'kitchen', value: 21 }
2: { room: 'kitchen', value: 21.7 }
3: { room: 'kitchen', value: 'n/a' }
```

What happens?

### choices
1. All three are stored; `value` becomes `text` with the third one.
2. Document 2 is refused, because 21.7 is not a whole number.
3. 1 and 2 are stored, 3 is refused. And a search for `value` greater than 21.5 does **not** find document 2.
4. 1 and 2 are stored, 3 is refused. A search for `value` greater than 21.5 finds document 2.

### why
Document 1 makes `value` a `long`. Document 2 is accepted, but the value is **cut** to 21 in the index: that is called coercion. Its `_source` still shows 21.7, which makes the bug hard to see. Document 3 fails with a 400:

`failed to parse field [value] of type [long] in document with id '3'. Preview of field's value: 'n/a'`

The cure is a mapping with `double` from the start, and a decision about missing values: leave the field out instead of sending `'n/a'`. This index needs a new mapping and a reindex.
