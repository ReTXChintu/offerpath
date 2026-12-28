---
id: news-feed
title: "Classic: a news feed"
order: 8
minutes: 17
interviewWeight: 3
topics: [system design, news feed, fan-out, timeline, redis]
---

## concept
"Design the Twitter or Instagram home feed" is about one question: **when** do you build each user's timeline? When a post is written (**push**, fan-out on write), or when the timeline is read (**pull**, fan-out on read)?

- **Push**: on each new post, add its id to every follower's **inbox** (a Redis list per user, capped at a few hundred ids). Reading a timeline is one fast lookup. But a celebrity with 50 million followers means 50 million writes per post, and inboxes of inactive users are filled for nothing.
- **Pull**: on each read, fetch the latest posts of everyone the user follows and merge them. Writes are cheap; reads are slow for users who follow many accounts.
- **Hybrid** (what large feeds do): push for normal accounts, pull for celebrities, and **merge both at read time**.

## step hybrid-publish
title: Fan-out on write, except celebrities
kind: code
lang: javascript
check: script
minutes: 7

### concept
On publish, the feed service looks at the author's follower count:

- below the **celebrity threshold**: push the post into each follower's inbox, newest first, and trim the inbox to a fixed size (Redis `LPUSH` then `LTRIM`), so memory stays bounded;
- at or above it: don't fan out; the post stays in the author's own list and is pulled when followers read.

The fan-out itself runs in **background workers** from a queue, so the author's "Post" button returns at once.

### interview
I use a hybrid fan-out. For normal accounts a worker pushes the new post id into each follower's inbox in Redis, trimmed to a few hundred items, so reading the feed is one lookup. For accounts above a follower threshold I skip the fan-out, because millions of writes per post would be too slow, and merge their recent posts in at read time.

### task
Write `createFeed({ followersOf, threshold, inboxSize = 100 })`. `followersOf(authorId)` returns an array of user ids. Return `{ publish(post), inboxOf(userId) }`:

- `publish({ id, authorId, at })`: if the author has **fewer** than `threshold` followers, put the post at the **front** of each follower's inbox, keep at most `inboxSize` posts there (drop the oldest), and return the number of inbox writes (one per follower). Otherwise don't fan out, and return `0`.
- `inboxOf(userId)` returns the user's inbox, newest first (an empty array for a user with none).

### hints
1. Keep a Map from user id to an array of posts. A celebrity is someone with at least threshold followers.
2. Add new posts at the start of the array, and after each add cut it down to inboxSize.
3. Return how many followers you wrote to; for a celebrity, return zero and leave the inboxes alone.

## step merge-timeline
title: Merge the timeline at read time
kind: code
lang: javascript
check: script
minutes: 6

### concept
At read time the timeline is the user's inbox **plus** the recent posts of the celebrities they follow. Each list is already sorted newest first, so you can **merge** them like the merge step of merge sort (a k-way merge, with a heap when there are many lists) and stop after `limit` posts: you never sort everything.

Watch for **duplicates**: the same post can be in two lists (for example an account crossed the threshold while its posts were still in inboxes). Keep each post id once.

### interview
At read time I merge the user's precomputed inbox with the recent posts of the celebrities they follow. Every list is already sorted by time, so a k-way merge gives the newest posts and stops at the page size. I remove duplicates by post id and cache the merged page for a short time.

### task
Write `mergeTimeline(inbox, celebrityLists, limit)`:

- `inbox` is an array of posts `{ id, at }`, newest first; `celebrityLists` is an array of such arrays, each newest first;
- return the `limit` newest posts from all of them, newest first (for the same `at`, the higher `id` first), each post id only once;
- don't change the input arrays.

### hints
1. The simplest correct way: put everything in one list, remove repeated ids, sort newest first, and take the first limit posts.
2. A Set of the ids you've already taken makes duplicates easy to skip.
3. For a faster version, keep a position in each list and repeatedly take the newest head among them until you have limit posts.

## step feed-tradeoffs
title: Explain the feed design
kind: explain
minutes: 4
prompt: "How would you build the home timeline for a social app where some accounts have millions of followers? Explain push vs pull and what you'd choose."
keyPoints: [push or fan-out on write puts each new post into followers' inboxes so reads are fast, push is too expensive for celebrities with millions of followers, pull or fan-out on read merges followed accounts' posts at read time so writes are cheap but reads are slow, a hybrid pushes for normal accounts and pulls celebrities at read time, fan-out runs in background workers from a queue, inboxes are capped lists in a cache like Redis]

### concept
Put the whole answer together: the two strategies, where each breaks, the hybrid, and where the work runs. Mention one extra detail if you have time: inactive users can be skipped by the fan-out and rebuilt by pull when they come back.

### interview
I'd use a hybrid. Normal posts are fanned out on write by background workers into each follower's capped inbox in Redis, so reading the feed is fast. Celebrity posts are pulled at read time and merged with the inbox, which avoids millions of writes per post. Inactive users can be skipped by the fan-out and rebuilt on their next visit.
