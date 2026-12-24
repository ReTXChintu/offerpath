---
id: queries
title: Query operators and projection
order: 2
minutes: 20
interviewWeight: 3
topics: [mongodb, query operators, projection, elemMatch, regex]
---

## step operators-and-projection
title: Comparison operators, $in and projection
kind: code
lang: javascript
check: script
minutes: 5

### concept
A filter is a document. Plain values mean "equals"; operators start with `$`:

```js
// price from 100 to 500, in books or toys
await db.collection('products').find(
  { price: { $gte: 100, $lte: 500 }, category: { $in: ['books', 'toys'] } },
  { projection: { _id: 0, name: 1, price: 1 } },
).sort({ price: 1 }).toArray();
```

- `$eq`, `$ne`, `$gt`, `$gte`, `$lt`, `$lte`, `$in`, `$nin`.
- Several fields in one filter are joined with **AND**.
- Two conditions on the **same field** go in the **same** object: `{ price: { $gte: 100, $lte: 500 } }`. Writing the key `price` twice keeps only the last one (it's a JavaScript object).

**Projection** chooses the fields you get back. `1` = include, `0` = exclude. You can't mix include and exclude in one projection, except `_id: 0`, because `_id` is included unless you say otherwise. Sending fewer fields means less network and memory, and it can let an index answer the query alone (a *covered query*).

### interview
Filters are documents: plain values mean equality and $-operators like $gt, $lte, $in and $ne do comparisons; fields in one filter are ANDed, and range conditions on one field go in the same object. I always project only the fields the screen needs, with _id excluded explicitly when I don't want it, because it saves network and memory and can make a query covered by an index.

### task
Write `midPriced(db)`. It returns the products in category **books** or **toys** with a price **from 100 to 500** (both included), sorted by price ascending, then by name ascending. Return only `name`, `category` and `price` (no `_id`).

### hints
1. One filter object: a range on price using two comparison operators in the same object, and a list match on category.
2. Pass a projection that includes the three fields and turns off the id, then sort by price and name, and read the cursor with toArray.

## step elem-match
title: Arrays of objects: $elemMatch
kind: code
lang: javascript
check: script
minutes: 5

### concept
Querying arrays is where many people slip. Our orders look like this:

```js
{ status: 'paid', items: [ { sku: 'P007', qty: 1, price: 80 }, { sku: 'P019', qty: 3, price: 20 } ] }
```

Dot notation reaches into array items: `{ 'items.sku': 'P007' }` means "some item has sku P007". Fine for one condition. But with **two** conditions:

```js
{ 'items.sku': 'P007', 'items.qty': { $gte: 2 } }
```

this means "some item has sku P007 **and** some item (maybe another one!) has qty ≥ 2". The order above matches, though P007's qty is 1.

To say "**one** item matches all conditions", use `$elemMatch`:

```js
{ items: { $elemMatch: { sku: 'P007', qty: { $gte: 2 } } } }
```

### interview
Dot notation on an array of objects applies each condition to any element separately, so two conditions can be met by two different elements. When all conditions must hold for the same element, I use $elemMatch. It's a classic source of wrong results that look right in tests with small data.

### task
Write `bulkBuys(db, sku)`. It returns the number of **orders** that contain the product `sku` with a quantity of **at least 2 in that same item**.

### hints
1. Your filter must say that a single element of items has both the sku and the quantity condition.
2. Use $elemMatch on items with both conditions inside it, and count with countDocuments.

## step array-contains
title: What matches an array field?
kind: predict
minutes: 3
answer: 2

### concept
For a field that holds an array of plain values, an equality filter matches when **any element** equals the value. There is no special "contains" operator for that.

- `{ tags: 'sale' }`: tags contains `'sale'`.
- `{ tags: { $all: ['sale', 'gift'] } }`: contains both, in any order.
- `{ tags: ['sale', 'gift'] }`: the **whole array** equals exactly `['sale', 'gift']`, same order.
- `{ tags: { $size: 2 } }`: exactly 2 elements.

### interview
An equality filter on an array field matches when any element equals the value, so finding products tagged sale is just a plain equality. $all needs every listed value, $size matches the length, and comparing with a whole array literal means exact equality, order included.

### task
Three products:

```js
{ name: 'A', tags: ['sale'] }
{ name: 'B', tags: ['gift', 'sale'] }
{ name: 'C', tags: ['sale', 'gift', 'new'] }
```

Which ones match `find({ tags: ['sale', 'gift'] })`?

### choices
1. A, B and C
2. B and C
3. None of them
4. Only B

### why
An array literal in an equality filter matches only an identical array: same items, same order. B has the items in the other order and C has an extra item, so nothing matches. For "has both" you would write `$all`.

## step exists-or-regex
title: $exists, $or and a careful $regex
kind: code
lang: javascript
check: script
minutes: 5

### concept
Documents in one collection can have different fields, so you sometimes ask "is this field there?":

- `{ lastLoginAt: { $exists: false } }`: the field is missing.
- `{ lastLoginAt: null }`: the field is missing **or** is `null`. Not the same!

`$or` takes a list of filters: `{ $or: [ { plan: 'team' }, { age: { $lt: 25 } } ] }`. For "same field, many values", `$in` is simpler and faster than `$or`.

`$regex` matches text. Two things to know:

- Only a **prefix** regex that is case sensitive (`/^Ara/`) can use an index well. `/ara/i` has to look at every value.
- Never put user input straight into a regex: characters like `.` `*` `(` change its meaning, and a nasty pattern can make the server work very hard. Escape it first.

For real search use a **text index** (`$text`) or Atlas Search.

### interview
$exists checks whether a field is present, while equality with null also matches missing fields, so I pick deliberately. $or combines whole filters, and for one field with many values I use $in. Regex queries only use an index well when they're anchored prefixes and case sensitive, and I always escape user input before building a regex; for real search I'd use a text index or Atlas Search.

### task
Write two functions:

1. `inactiveOrTeam(db)` returns the `email` of users who have **never logged in** (no `lastLoginAt` field) **or** are on the `team` plan, sorted by email. Return an array of strings.
2. `namesStartingWith(db, prefix)` returns the `name` of users whose name **starts with** `prefix` (case sensitive), sorted by name, as an array of strings. `prefix` comes from a search box, so it may contain characters like `.` or `(`: they must match literally.

### hints
1. The first filter is an or of two conditions: the login field does not exist, or the plan equals team. Project the email and turn each document into its email.
2. For the prefix, anchor the pattern at the start and escape every special regex character in the input before building the RegExp.
