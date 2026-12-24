---
id: prisma-queries
title: Prisma: Queries
order: 4
minutes: 24
interviewWeight: 3
topics: [orm, prisma]
---

## step prisma-filtering
title: Filtering: AND / OR / NOT, contains, in, some / every / none
kind: code
lang: javascript
check: lib
minutes: 6

### concept
```js
where: { city: 'Pune' }                                   // equals
where: { views: { gt: 100, lte: 300 } }                    // gt, gte, lt, lte
where: { city: { in: ['Pune', 'Delhi'] } }                 // in / notIn
where: { title: { contains: 'SQL' } }                      // contains, startsWith, endsWith
where: { title: { contains: 'sql', mode: 'insensitive' } } // Postgres/Mongo only (not SQLite/MySQL)
where: { bio: null }                                      // IS NULL
where: { NOT: { city: 'Delhi' } }
where: { OR: [{ city: 'Pune' }, { views: { gte: 250 } }] }
where: { AND: [{ published: true }, { views: { gt: 100 } }] } // same as two keys in one object
```

## Relation filters

For a **list** relation (`posts`, `tags`):

| Filter | Meaning |
|---|---|
| `posts: { some: {...} }` | at least one post matches |
| `posts: { every: {...} }` | **all** posts match (true when the user has **no** posts!) |
| `posts: { none: {...} }` | no post matches. `none: {}` = has no posts at all |

For a **single** relation (`author`, `profile`): `author: { is: { city: 'Pune' } }` or just `author: { city: 'Pune' }`, and `isNot`.

```js
// users who wrote at least one post tagged "sql"
prisma.user.findMany({ where: { posts: { some: { tags: { some: { name: 'sql' } } } } } });
```

Prisma turns relation filters into `EXISTS (SELECT ...)` / `IN (SELECT ...)` subqueries — look at the SQL panel.

### interview
Prisma's where is an object: several keys mean AND, and there are explicit AND, OR and NOT. For list relations I use some, every and none, which become subqueries. A classic trap: every is also true when the list is empty, so a user with no posts matches 'every post is published'.

### task
Return `{ a, b, c, d, e }`. Each is an array, ordered by `id`:

- `a`: **titles** of posts whose title contains `'NestJS'` **OR** that have **250 or more** views
- `b`: **names** of users whose city is **in** Pune or Mumbai
- `c`: **names** of users with **some** post tagged `'sql'`
- `d`: **names** of users with **no** posts (`none`)
- `e`: **names** of users whose posts are **every** one published (think about Zoya!)


Your code is the body of an async function on a fresh copy of the sample database. It can use: `prisma, Prisma`. `return` the value the task asks for.

### hints
1. a: `OR: [{ title: { contains: 'NestJS' } }, { views: { gte: 250 } }]`. c: `posts: { some: { tags: { some: { name: 'sql' } } } }`. d: `posts: { none: {} }`. e: `posts: { every: { published: true } }`.

## step prisma-select-include
title: select vs include (and over-fetching)
kind: code
lang: javascript
check: lib
minutes: 6

### concept
By default Prisma returns **all scalar fields** and **no relations**.

- `include` = all scalar fields **plus** these relations.
- `select` = **only** these fields (scalars and/or relations). Nothing else.
- You cannot use both at the **same level**. But you can nest: `select: { author: { select: { name: true } } }`.
- `_count` gives the number of related rows without loading them.

```js
// include: every post column + the full author row  (over-fetching)
prisma.post.findMany({ include: { author: true } });

// select: just what the page needs
prisma.post.findMany({
  select: {
    title: true,
    author: { select: { name: true } },
    _count: { select: { comments: true } },
  },
});
```

**Over-fetching** = loading data you do not use. It costs database time, network, memory, and can **leak** fields (password hashes!). In an API, `select` is the safer default. (Prisma 6 also has `omit: { password: true }`.)

Note: in Prisma 6, `include` of a relation sends **a second query** (`WHERE id IN (...)`), not a JOIN. The preview feature `relationJoins` (`relationLoadStrategy: 'join'`) makes it one JOIN query on Postgres/MySQL.

### interview
include returns all fields plus the relations I name; select returns only the fields I name, and I can nest select inside relations. I prefer select in APIs to avoid over-fetching and to avoid leaking fields like password hashes. _count gives relation counts without loading the rows.

### task
A home page needs, for every **published** post (ordered by `id`): its `title`, the **author's name**, and the **number of comments**. Nothing more.

Each item must look like:
`{ title: 'Intro to Prisma', author: { name: 'Asha' }, _count: { comments: 2 } }`


Your code is the body of an async function on a fresh copy of the sample database. It can use: `prisma, Prisma`. `return` the value the task asks for.

### hints
1. `select: { title: true, author: { select: { name: true } }, _count: { select: { comments: true } } }`

## step prisma-pagination
title: Ordering and pagination: skip/take vs cursor
kind: code
lang: javascript
check: lib
minutes: 6

### concept
```js
// Offset pagination: page 3, 10 per page
prisma.post.findMany({ orderBy: { id: 'asc' }, skip: 20, take: 10 });

// Cursor pagination: 10 posts AFTER the post with id 42
prisma.post.findMany({
  orderBy: { id: 'asc' },
  cursor: { id: 42 },   // must be a unique field
  skip: 1,              // skip the cursor row itself
  take: 10,
});

// Sort by more than one field (always end with a unique field for a stable order)
orderBy: [{ views: 'desc' }, { id: 'asc' }]
```

| | Offset (`skip/take`) | Cursor |
|---|---|---|
| SQL | `LIMIT 10 OFFSET 20` | `WHERE id > 42 LIMIT 10` (roughly) |
| Jump to page 7 | yes | no (only next / previous) |
| Speed on deep pages | **slow**: the DB still reads and throws away the skipped rows | **fast**: uses the index |
| New rows while paging | rows can **repeat or be missed** | stable |
| Good for | admin tables with page numbers | infinite scroll, feeds, APIs |

`take: -10` goes backwards from the cursor.

### interview
Offset pagination with skip and take is simple and lets users jump to any page, but deep pages are slow because the database still scans the skipped rows, and inserts can shift the pages. Cursor pagination says 'give me N rows after this unique id'; it uses the index, so it is fast and stable — I use it for feeds and infinite scroll. I always add a unique field at the end of orderBy so the order is stable.

### task
Published posts, sorted by **views (highest first)**, then `id`. Page size **2**. Get **page 2** twice:

- `offset`: with `skip` / `take`
- `cursor`: with a `cursor` — the last post on page 1 has **id 5**

Both must be arrays of **titles**, and they must be equal.


Your code is the body of an async function on a fresh copy of the sample database. It can use: `prisma, Prisma`. `return` the value the task asks for.

### hints
1. Page 2 with offset: `skip: 2, take: 2`. With cursor: `cursor: { id: 5 }, skip: 1, take: 2` (skip 1 = do not repeat the cursor row).

## step prisma-aggregate
title: aggregate, groupBy and _count
kind: code
lang: javascript
check: lib
minutes: 6

### concept
```js
// One row of totals
const s = await prisma.post.aggregate({
  where: { published: true },
  _sum: { views: true }, _avg: { views: true }, _max: { views: true }, _count: { _all: true },
});
// s = { _sum: { views: 910 }, _avg: { views: 151.6 }, _max: { views: 300 }, _count: { _all: 6 } }

// GROUP BY
const g = await prisma.post.groupBy({
  by: ['authorId'],
  where: { published: true },          // WHERE (before grouping)
  _sum: { views: true },
  _count: { _all: true },
  having: { views: { _sum: { gt: 100 } } }, // HAVING (after grouping)
  orderBy: { _sum: { views: 'desc' } },
});

// Count relations, per row
prisma.user.findMany({ select: { name: true, _count: { select: { posts: true } } } });

// Just count
prisma.post.count({ where: { published: true } });
```

`groupBy` can only group by **scalar fields of the same model** (`authorId`, not `author.name`). To show names, group by the id and then load the names with one `findMany({ where: { id: { in: ids } } })` — or write `$queryRaw` with a JOIN.

### interview
For totals I use aggregate with _sum, _avg, _min, _max and _count. For GROUP BY I use groupBy with by, where, having and orderBy. groupBy works on the model's own columns, so to show related names I group by the foreign key and load the names in a second query, or use raw SQL. To count relations per row I use _count inside select.

### task
Return `{ totalViews, publishedCount, perAuthor, comments }`:

- `totalViews`, `publishedCount`: sum of views and count of **published** posts (one `aggregate`)
- `perAuthor`: for published posts, `groupBy` `authorId`, highest total views first, as `[{ authorId, posts, views }]`
- `comments`: an object `{ Asha: 1, Ravi: 2, ... }` — how many comments **each user wrote** (use `_count`)


Your code is the body of an async function on a fresh copy of the sample database. It can use: `prisma, Prisma`. `return` the value the task asks for.

### hints
1. `aggregate({ where: { published: true }, _sum: { views: true }, _count: { _all: true } })`. groupBy needs `orderBy: { _sum: { views: 'desc' } }`. Comments: `select: { name: true, _count: { select: { comments: true } } }`.
