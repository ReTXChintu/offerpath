---
id: performance
title: What renders again, and what it costs
order: 12
minutes: 20
interviewWeight: 2
topics: [vue, vue performance, vue shallowref, vue v-memo]
---

## step stable-props
title: Fifty rows for one click
kind: code
lang: vue
check: script
minutes: 8

### concept
In React a parent's render renders all children, unless `memo` stops it. In Vue every component is as if in `memo`:

- a component renders again when **reactive state its template read** has changed, or when a **prop has a new value** (`Object.is`);
- a parent that renders again doesn't touch a child whose props are the same.

So the question is what you pass down. Two habits cost a lot in lists:

```vue
<Row v-for="r in rows" :key="r.id" :row="r" :current-id="currentId" />
<Row v-for="r in rows" :key="r.id" :row="r" :options="{ dense: true }" />
```

The first gives **every** row a new prop when the current one changes. The second makes a new object for each row whenever the parent renders.

Handlers are no problem: a listener for an event the child **declares** with `defineEmits` doesn't count as a changed prop. A listener for an event it doesn't declare may, one more reason to declare them.

A slot costs too: a child with slot content that depends on the parent's state is rendered again with it.

To find out who renders: the performance tab of Vue DevTools, or `onRenderTriggered` in the component, which names the key that did it.

### interview
Vue tracks per component, so a parent's re-render doesn't re-render children whose props haven't changed; it's like memo by default. In lists I keep props stable: I pass a boolean such as active instead of the selected id, so only two rows change, and I don't create objects or arrays inline in the template. I measure with Vue DevTools or onRenderTriggered before I optimise.

### task
`JobTable` has 50 rows. A click on a row renders all 50 again, and so does every key in the note field.

Change what the table passes down (and what `JobRow` accepts), so that

- choosing another row renders only the **two** rows that change;
- typing a note renders no row at all.

The page stays the same.

### hints
1. For both cases ask: which prop of a row is a different value than before, although nothing about this row has changed?
2. Compare the id in the table and pass the row a boolean. Make the format object once, as a constant in the script, and pass that.

### why
The comparison moved up by one level. The table still does it 50 times, which costs nothing. The rows got the same `false` as before, so Vue left 48 of them alone.

## step shallow-ref
title: Ten thousand objects nobody edits
kind: code
lang: typescript
check: script
minutes: 6

### concept
A `ref` is **deep**: every object you reach through it is wrapped in a proxy, every property that is read is tracked. For a form that is what you want. For ten thousand rows from a server, which are only ever replaced, you pay and get nothing.

`shallowRef` follows only `.value` itself:

```ts
const rows = shallowRef<Row[]>([]);
rows.value = await load(); // noticed
rows.value[0].name = 'x'; // NOT noticed
rows.value = [...rows.value, row]; // noticed
```

With it you are back at React's rule: change by replacing. `triggerRef(rows)` says "it has changed" by hand after a change in place.

`markRaw(obj)` tells Vue never to wrap an object. Use it, or a `shallowRef`, for instances of other libraries: a chart, a map, an editor. A proxy around them can break them, because `this` inside is then the proxy.

When only 30 of 10,000 rows can be seen, the DOM is the real cost. Then virtual scrolling helps more than anything on this page.

### interview
ref is deep, so every nested object becomes a proxy and is tracked. For large data that is only replaced as a whole, I use shallowRef, which tracks just the assignment, and update immutably. I also use shallowRef or markRaw for instances of third-party classes. But for a long list I would first look at virtual scrolling, because rendering the DOM costs more.

### task
`usePrices` keeps the whole price list in a deep `ref`. Change it:

- the entries in `prices` are plain objects, not proxies;
- `replace(list)` and `setPrice(id, price)` are still noticed by everybody who shows the prices, and by `average`;
- `setPrice` doesn't change the objects it was given.

### hints
1. With the other kind of ref, one of the two functions stops working. Which of them doesn't assign a new list?
2. Use shallowRef for the list. In setPrice assign a new array made with map, in which the one entry is a new object with the new price and all others are the same objects.

### why
Nobody wraps or tracks the entries now, and both functions say the same thing: here is a new list. Because the other entries are still the same objects, rows that get them as props don't render again.

## step v-memo
title: The number that stays behind
kind: predict
minutes: 6
answer: 2

### concept
Two directives skip work in the template:

- `v-once` renders a part once and never again.
- `v-memo="[a, b]"` renders it again only when one of the values in the array has changed. It is `useMemo` for a piece of template, **with** a dependency list, and with the same danger: forget one, and the page is wrong.

```vue
<li v-for="row in rows" :key="row.id" v-memo="[row.id === current]">…</li>
```

With 10,000 plain elements in one component, this saves comparing all of them when only the current one changes. In a loop it must stand on the same element as `v-for`.

You will need it rarely. Vue's compiler already marks which parts of a template can change, so a render compares only those. Reach for `v-memo` after measuring, in lists of more than about a thousand entries.

### interview
v-memo skips updating a part of the template unless one of the listed values has changed. It helps in very long lists where only a few rows change. The risk is the same as with a wrong dependency array: a value that is missing from the list goes stale on the page. The compiler already optimises static parts, so I use it only after profiling.

### task
```vue
<script setup lang="ts">
import { ref } from 'vue';

const jobs = ref([
  { id: 1, title: 'Vue', applicants: 4 },
  { id: 2, title: 'React', applicants: 9 },
]);
const selected = ref(1);

function news() {
  jobs.value[0]!.applicants++;
  jobs.value[1]!.applicants++;
  jobs.value.push({ id: 3, title: 'Go', applicants: 2 });
}
</script>

<template>
  <button type="button" @click="news">News</button>
  <p v-for="job in jobs" :key="job.id" v-memo="[job.id === selected]">
    {{ job.title }}: {{ job.applicants }}
  </p>
</template>
```

What do the lines say after one click on **News**?

### choices
1. Vue: 5, React: 10, Go: 2
2. Vue: 4, React: 9
3. Vue: 4, React: 9, Go: 2
4. Vue: 5, React: 9, Go: 2

### why
For the first two rows the listed value was the same as before, so Vue reused what it had rendered, with the old numbers. The new row had nothing to reuse and was rendered. With `job.applicants` in the list as well, all three would be right.
