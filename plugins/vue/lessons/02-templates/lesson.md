---
id: templates
title: Conditions and lists
order: 2
minutes: 15
interviewWeight: 2
topics: [vue, vue directives, vue v-if, vue v-show, vue v-for, vue key]
---

## step if-show-for
title: v-if, v-show and v-for
kind: code
lang: vue
check: script
minutes: 8

### concept
Where React uses `&&`, `? :` and `map` in JSX, a template has directives:

```vue
<p v-if="error">{{ error }}</p>
<p v-else-if="!jobs">Loading…</p>
<ul v-else>
  <li v-for="(job, index) in jobs" :key="job.id">{{ index + 1 }}. {{ job.title }}</li>
</ul>
```

- `v-else` must stand directly after the element with `v-if`.
- To put a condition or a loop around several elements without a wrapper, use `<template v-if="…">`.
- Don't put `v-if` and `v-for` on the same element. In Vue 3 `v-if` goes first and can't see the loop's variable. Filter in a `computed`, or put one of them on a `<template>`.

`v-if` and `v-show` look alike and are different:

| | `v-if` | `v-show` |
|---|---|---|
| false | the element doesn't exist | it exists, with `display: none` |
| changing | creates and destroys it, with its components and their state | sets one style |
| at the start, false | costs nothing | is rendered anyway |

So `v-show` for what is toggled often or must keep its state, `v-if` for what is rarely needed.

### interview
v-if really creates and destroys the element, including child components, their state and their listeners. v-show always renders it and only toggles display none. So v-if is cheaper when the condition is rarely true, and v-show when something is toggled often or has to keep what the user typed. I never combine v-if and v-for on one element, because v-if is evaluated first; I filter in a computed instead.

### task
Finish `JobList.vue`. It gets `jobs` and `error` from its parent (`defineProps` has its own lesson; here it is given).

Show exactly one of these:

- `<p class="error">` with the error, if there is one;
- `<p class="loading">` **Loading…** while `jobs` is `null`;
- `<p class="empty">` **No jobs yet** for an empty list;
- otherwise a `<ul>` with one `<li>` per job: **Orbit: Frontend Engineer**.

The button **Notes** opens and closes the panel `.notes`. It is closed at first, and what was typed in it must still be there when it is opened again.

### hints
1. The four cases exclude each other, so they are one chain. The notes are a separate question: what happens to a textarea that stops existing?
2. Chain the first three with v-if, v-else-if and v-else-if, and give the list v-else and a loop with the job's id as the key. Keep the panel's state in a ref that the button flips, and hide the panel with v-show, so it is never destroyed.

### why
The list's chain made and removed elements. The panel only changed a style, so the browser kept the text for you. With `v-if` you would have to keep the text in a ref yourself, which is also a good answer.

## step keys
title: The note on the wrong row
kind: code
lang: vue
check: script
minutes: 7

### concept
`:key` does what `key` does in React: it says which item is which between two versions of a list. Vue reuses the row, with its DOM and its **component state**, for the item with the same key.

With the **index** as the key, the second row stays "row 1" when the first is removed, so it keeps the state that belonged to the removed one. Without a key Vue does the same: it changes the rows in place.

A key must be unique among its siblings and belong to the item: an id from the data. Not the index, and not `Math.random()`, which makes every row new each time.

The key is also a tool. Give a component `:key="userId"` and it starts from nothing for every user, as in React.

### interview
The key tells Vue the identity of a list item, so it can move the existing row with its DOM and component state instead of patching rows in place. The index is not an identity: after a delete or a sort the state ends up on the wrong row. I use an id from the data. And I can change a component's key on purpose to reset its state.

### task
Each `CandidateRow` keeps its own note. Type a note for Ravi, remove Asha above, and the note stands beside the wrong person, or disappears.

Repair `CandidateList.vue`. `CandidateRow.vue` is right as it is.

### hints
1. Vue thinks that the row in the second place is still the same one, only with other data. What told it so?
2. Use the candidate's id as the key in the loop. The index is still fine for showing the number.

### why
The row belongs to a person now, not to a place. Removing Asha destroyed Asha's row, and the others were moved with everything they knew.
