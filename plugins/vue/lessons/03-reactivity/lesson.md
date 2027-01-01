---
id: reactivity
title: "Reactivity: ref, reactive, computed"
order: 3
minutes: 28
interviewWeight: 3
topics: [vue, vue reactivity, vue ref, vue reactive, vue computed, vue proxy]
---

## step computed
title: Derive, don't store
kind: code
lang: vue
check: script
minutes: 6

### concept
```ts
const price = ref(20);
const amount = ref(3);
const total = computed(() => price.value * amount.value);
```

`computed` is `useMemo` without the dependency list. While the function runs, Vue notes what it reads. A computed is:

- **lazy**: it runs when somebody first reads it;
- **cached**: read it a hundred times, and it runs again only after something it read has changed;
- **dynamic**: in `a.value ? b.value : 0`, `b` counts only while `a` is true;
- a ref you can only read: `.value` in the script, unwrapped in the template. Keep its function free of side effects.

The mistake to look for in reviews is a **function called from the template**, `{{ total() }}`. It gives the same page, and runs on **every** render of the component, whatever changed.

And don't `sort()` or `reverse()` an array inside a computed: both change the original. Copy it first, or use `toSorted()`.

### interview
A computed derives a value from reactive state. It tracks what it reads by itself, runs lazily and caches the result until one of those sources changes. A method in the template gives the same output, but runs on every render. So I use computed for everything derived, keep it free of side effects, and use methods for events.

### task
`JobSearch` filters 3 jobs, but imagine 3,000. `filterJobs` counts its own calls in `stats`. The function `visible()` is called twice in the template, and again when you only type a note.

Make the list filter **once** per change of the query, and not at all when the note changes. The page stays as it is.

### hints
1. visible is a function, so nothing remembers its result. What does the result depend on?
2. Make visible a computed around the same call of filterJobs, and drop the brackets where the template uses it.

### why
The computed read `jobs` and `query`, so only those can make it run again. Both places in the template shared one result. The note made the template render, but the computed answered from its cache.

## step tiny-reactivity
title: How Vue knows, in twenty lines
kind: code
lang: typescript
check: script
minutes: 9

### concept
"How does Vue's reactivity work?" is the most common Vue question. The answer is short:

1. `reactive(obj)` returns a **Proxy** around the object. The proxy hears every read and every write.
2. While an *effect* runs (a component's render, a computed, a watcher), it is noted as the active one.
3. **track**: a read adds the active effect to the set for this object and this key.
4. **trigger**: a write that changes the value runs the effects in that set again.

```text
targetMap: WeakMap { object → Map { key → Set { effect, effect } } }
```

A `ref` does the same with a getter and a setter for `value`, because a proxy can't wrap a number. That is the reason for `.value`.

The traps of the next step all follow from this: whoever gets around the proxy is neither heard reading nor writing.

Real Vue adds batching (effects of components wait in a queue and run once), nested objects, arrays, clean-up of old dependencies, and more. The idea is the one above.

### interview
reactive wraps an object in a Proxy. When a component renders, or a computed runs, it is the active effect, and every property it reads records that effect as a subscriber for that object and key. A write through the proxy looks the subscribers up and schedules them. A ref is the same idea with a getter and setter on value, for primitives. So Vue tracks at the level of a property and needs no dependency arrays.

### task
Write `reactive` and `effect`, without importing Vue.

- `effect(fn)` runs `fn` at once, and again whenever a property that `fn` read gets a new value.
- Writing a property that `fn` never read doesn't run it.
- Writing the value that is already there doesn't run it (compare with `Object.is`).
- Two objects with the same key are not mixed up, and one property can have several effects.

Effects run at once here, one after the other; there is no queue to write.

### hints
1. You need a variable that says which effect is running now, and a place that remembers, for each object and key, who read it.
2. In the proxy's get handler, if an effect is active, add it to the set of this object and key. In the set handler, compare with the old value first, store the new one, then run a copy of that set. The effect function sets the active variable, calls the function and clears the variable again.

### why
Your effect never listed its dependencies. It told you by reading. A component's render is such an effect, and that is why Vue updates only the components that read what changed.

## step two-objects
title: Who was told?
kind: predict
minutes: 4
answer: 2

### concept
`reactive(obj)` doesn't change `obj`. It returns another object, the proxy, and only the proxy listens:

```ts
const raw = { n: 0 };
const state = reactive(raw);
state === raw; // false
```

Both have the same data behind them. A write to `raw` changes the data, and nobody hears it. So don't keep the raw object around: write `reactive({ … })` at once.

Unlike React state, reactive objects are **deep** and are changed in place. `state.items.push(x)` and `job.value.address.city = 'Pune'` are normal Vue code, and the page follows. There is no need to copy.

### interview
reactive returns a proxy, and only access through the proxy is tracked. The raw object still works, but writes to it notify nobody, so I never keep a reference to it. Through the proxy I can mutate deeply, with push for example, and don't need immutable updates as in React.

### task
```vue
<script setup lang="ts">
import { reactive } from 'vue';

const raw = { n: 0 };
const state = reactive(raw);
</script>

<template>
  <button class="a" @click="raw.n++">A</button>
  <button class="b" @click="state.n++">B</button>
  <p>{{ state.n }}</p>
</template>
```

You click **A**, and then **B**. What does the page show after each click?

### choices
1. 1, then 2
2. 0, then 1
3. 0, then 2
4. 0, then 0

### why
A wrote past the proxy: the data was 1, and the page still said 0. B wrote through the proxy, from 1 to 2, and the template that had read `n` ran again. Bugs of this kind hide until something else updates the page.

## step lost
title: Two ways to lose it
kind: code
lang: vue
check: script
minutes: 9

### concept
A value stays connected only as long as it is read **through** the proxy or the ref. The two classic ways to lose the connection:

**Taking a value out.** `const { city } = state` reads `city` once and gives you a string. A string can't tell anybody anything.

```ts
const { city } = toRefs(state); // a ref for each property, still connected
const city = toRef(state, 'city'); // only one
const city = computed(() => state.city); // read-only
```

**Replacing the whole object.** `state = reactive(newData)` puts another object in the variable. Everybody who read the old one goes on listening to the old one.

```ts
Object.assign(state, newData); // fill the same object
state.value = newData; // or use a ref: its value may be replaced
```

This is why many teams use `ref` for everything: it holds primitives and objects, can be replaced, and the `.value` shows you where reactivity is. The Vue docs recommend it too.

One exception to the first rule: since Vue 3.5 `const { job } = defineProps()` is safe, because the compiler turns `job` back into `props.job`.

### interview
reactive has two traps. Destructuring copies the current value out, so I use toRefs, toRef or a computed. And assigning a new object to the variable leaves everyone listening to the old one, so I assign into it, or use a ref, whose value can be replaced. Because of these I default to ref. Props are the exception: since 3.5 the compiler keeps destructured props reactive.

### task
In `JobFilter.vue` the sentence never follows the fields, and **Reset** does nothing you can see. Both have the reason above.

Make the page tell the truth:

- typing a city changes the sentence: **Jobs in Mumbai, 0+ years**;
- choosing years does too;
- **Reset** brings back Pune and 0, in the fields and in the sentence, and typing still works after it.

### hints
1. Look for the line that takes values out of the object, and for the line that puts another object in the variable. Everything else is fine.
2. Either keep the reactive object: make it a constant, take the two values out with toRefs, and reset by assigning the defaults into it. Or hold the filter in a ref and replace its value, and let the template read the fields from it.

### why
Reading through the object kept the template connected, and there was only one object from beginning to end, or one ref around it.
