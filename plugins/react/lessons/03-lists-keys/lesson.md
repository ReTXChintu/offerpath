---
id: lists-keys
title: Lists and keys
order: 3
minutes: 10
interviewWeight: 3
topics: [react, keys, lists, reconciliation, virtual dom]
---

## concept
When state changes, React renders your components again and gets a new tree of elements (the "virtual DOM"). It **compares** the new tree with the old one (reconciliation) and changes only what is different in the real DOM. In a list, the **key** tells React which item is which between two renders.

## step index-key-bug
title: The index-as-key bug
kind: code
lang: jsx
check: script
minutes: 6

### concept
With `key={index}`, the key belongs to the **position**, not to the item. Remove the first item, and every item moves up one position:

| Position (key) | Before | After removing "Buy milk" |
|---|---|---|
| 0 | Buy milk | Walk the dog |
| 1 | Walk the dog | Pay rent |
| 2 | Pay rent | (gone) |

React sees: key 0 still exists, key 1 still exists, key 2 is gone. So it **keeps** the DOM nodes and component state of rows 0 and 1, only changes their text, and deletes row 2. Anything that lives inside a row, like what you typed into an `<input>`, a checkbox, or a child's `useState`, now sits next to the **wrong** item.

With a **stable id** as the key, React knows "Buy milk" was removed, deletes exactly that row, and the other rows keep their own input and state.

- Keys must be **stable** (same item, same key every render) and **unique among siblings**.
- Index keys are fine only for a list that never reorders, filters, or removes, and has no state inside its rows.
- `key={Math.random()}` is worse: every render makes new keys, so every row is thrown away and mounted again.

### interview
Keys tell React which list item is which between renders, so it can keep the right DOM nodes and state. If I use the index and the list is filtered, reordered, or an item is removed, the keys move to different items, and typed text or child state stays at the old position, next to the wrong item. So I use a stable unique id from the data.

### task
`TodoList` (default export) shows todos. Each row has its text, a note input (not controlled: the browser keeps what you type) and a `Remove …` button.

Try it in your head: type a note next to "Buy milk", then remove "Buy milk". The note jumps to "Walk the dog". Fix the bug. Every todo already has an `id`.

### hints
1. Look at what the list uses as its key. After a removal, which todo gets key 0?
2. Use the todo's own id as the key, so the key travels with the todo.

## step pick-a-key
title: Which key?
kind: predict
minutes: 2
answer: 2

### concept
A good key is **stable** (the same item has the same key on every render), **unique among its siblings**, and comes **from the data** (a database id, a slug). It only has to be unique inside one list, not in the whole app. Keys are not passed to your component as a prop; if the child needs the id, pass it again as another prop.

### interview
A key should come from the data, like a database id: stable across renders and unique among siblings. Index keys break when the list changes order, and random keys remount every row on every render, which loses state and is slow.

### task
A list of job applications can be sorted and filtered, and each row has a "notes" field with its own state. Each application looks like `{ id: 'a91', company: 'Acme', role: 'Frontend' }`, and one company can appear twice. Which key is best?

### choices
1. `key={index}`
2. `key={app.company}`
3. `key={app.id}`
4. `key={Math.random()}`

### why
`app.id` is stable and unique. The index moves when the list is sorted or filtered, the company name can repeat (duplicate keys mix rows up), and a random key changes on every render, so every row is unmounted and mounted again and loses its notes.
