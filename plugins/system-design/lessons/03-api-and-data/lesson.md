---
id: api-and-data
title: API design and pagination
order: 3
minutes: 13
interviewWeight: 2
topics: [system design, api design, rest, pagination, idempotency]
---

## step api-shape
title: Sketch the API
kind: code
lang: javascript
check: script
minutes: 4

### concept
In the interview, the API takes two minutes: list the main calls with method, path and the important status codes. Rules that keep it clean:

- **Nouns in paths, verbs in methods.** `GET /posts/:postId/comments`, never `/getComments`.
- **Plural collections**, and nest a resource under its parent when it only lives there.
- `POST` creates (answer **201 Created**), `GET` reads, `PATCH` changes some fields, `PUT` replaces the whole thing, `DELETE` removes (answer **204 No Content**).
- Lists are **paginated**. For a feed or comments that change all the time, use a **cursor** ("give me 20 after this one"), not an offset ("skip 40").

### interview
I name the main endpoints with REST conventions: nouns in the path, the method as the verb, plural collections nested under their parent. Creating answers 201 and deleting 204. Every list is paginated, and for data that changes often I use cursor pagination, so new items don't make pages repeat or skip rows.

### task
Design the API for comments on blog posts. Fill `api` with four calls:

- `create`: add a comment to a post: `method`, `path`, `status`;
- `list`: the comments of a post: `method`, `path`, `pagination` (`'cursor'` or `'offset'`);
- `edit`: change the text of one comment: `method`, `path`;
- `remove`: delete one comment: `method`, `path`, `status`.

Write path parameters as `:postId` and `:commentId`. A comment lives under its post, but once it exists it can be addressed on its own (`/comments/:commentId`).

### hints
1. Read each starter line and ask: is the verb in the method, and is the path a plural noun?
2. Creating and listing comments use the same path under the post. Editing a single field is a partial change. A successful delete returns no body.

## step cursor-pages
title: Cursor pagination
kind: code
lang: javascript
check: script
minutes: 6

### concept
**Offset pagination** (`LIMIT 20 OFFSET 40`) has two problems:

1. The database still reads and throws away the first 40 rows, so deep pages get slow.
2. If a new comment arrives between page 1 and page 2, everything shifts by one: page 2 starts with the last item of page 1 again (or skips one when an item is deleted).

**Cursor pagination** (also called keyset) remembers **where the last page ended** and asks for items after it: `WHERE (created_at, id) < (last_created_at, last_id) ORDER BY created_at DESC, id DESC LIMIT 20`. It uses the index and new items don't shift anything. Sort by a unique pair, the time **and** the id, because two items can share a timestamp.

The client gets the cursor as an opaque string (`nextCursor`) and sends it back. When there is nothing after the page, `nextCursor` is `null`.

### interview
For feeds and long lists I use cursor pagination: the cursor holds the sort key of the last item, the time plus the id to break ties, and the next page asks for items after it. Unlike offset it stays fast on deep pages and doesn't repeat or skip items when new rows arrive. The trade-off is no "jump to page 7".

### task
Write `listPage(comments, { limit, cursor })`. Each comment is `{ id, createdAt }` (both numbers, ids are unique). The array is in no particular order.

- Pages are **newest first**: `createdAt` descending, and for the same `createdAt`, `id` descending.
- With no `cursor`, return the first page. Otherwise return the items that come **after** the cursor's item in that order.
- Return `{ items, nextCursor }`: at most `limit` items, and a string cursor for the next page, or `null` when this page reaches the end.
- Don't change `comments`.

The starter uses an offset as its cursor; the checks add a new comment between two page loads.

### hints
1. Sort a copy of the array with a compare function: first by time, newest first, then by id for equal times.
2. Put both the time and the id of the last item of the page into the cursor string. On the next call, split it back into two numbers.
3. An item comes after the cursor when its time is older, or the time is equal and its id is smaller. nextCursor is null when nothing is left after the page.

## step retry-safe
title: A retry that doesn't pay twice
kind: predict
minutes: 2
answer: 2

### concept
Networks fail **after** the server did the work: the request succeeded, but the answer got lost. The client sees a timeout and retries. For `GET`, `PUT` and `DELETE` that is safe, because they are **idempotent**: doing them twice leaves the same state as once. `POST` is not.

### interview
POST is not idempotent, so for creates that must happen once, like payments or orders, the client sends an idempotency key. The server stores the key with the result, and a retry with the same key gets the stored result instead of a second payment. The key expires after a day or so.

### task
A mobile app sends `POST /payments`. The server charges the card, but the response is lost and the app times out. What should the design do so the user can retry safely?

### choices
1. Retry the same POST; the database will reject a duplicate row anyway.
2. Never retry payments; show an error and ask the user to check later.
3. The app sends an idempotency key (a unique id per payment attempt) in a header; the server saves the key with the result and answers a retry with the saved result.
4. Change it to GET, because GET requests are safe to retry.

### why
A plain retry charges twice unless something unique ties the two requests together, and nothing in a plain POST does. An idempotency key is that unique thing: the first request stores "key → result", a retry finds the key and returns the same result without charging again. Stripe's API works this way. Never retrying is a bad experience, and GET must not change data.
