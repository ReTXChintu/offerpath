---
id: older-code
title: Older code, and Nuxt
order: 14
minutes: 25
interviewWeight: 2
topics: [vue, vue options api, vue 2, vue migration, nuxt]
---

## step options-api
title: The Options API, and Vue 2's blind spot
kind: predict
minutes: 6
answer: 3

### concept
Much existing code is written like this. It still works in Vue 3, and it is the same engine underneath:

```js
export default {
  props: { start: { type: Number, default: 0 } },
  emits: ['saved'],
  data() {
    return { count: this.start };
  },
  computed: {
    double() {
      return this.count * 2;
    },
  },
  watch: {
    count(now, before) {},
  },
  mounted() {},
  methods: {
    add() {
      this.count++;
    },
  },
};
```

To read it: everything is on `this`. `data` is a function, so every instance gets its own state. Methods and computeds must not be arrow functions, because those have no `this` of their own. Shared logic is in **mixins**, whose names appear on `this` from nowhere; composables replaced them.

**Vue 2** (out of support since the end of 2023) had no proxies. It gave each property of `data` a getter and a setter **once**, at the start. So it could not see

- a property that is added or deleted later. The repair was `Vue.set(obj, 'key', value)` or `this.$set`;
- `list[0] = x` and `list.length = 0`.

Vue 3's proxies hear all of these. The lab runs Vue 3 only; what is said about Vue 2 here comes from its documentation.

### interview
The Options API groups code by kind, data, computed, methods, watch, and the Composition API by feature, which makes logic reusable in composables and types better. Both are supported. In Vue 2 reactivity used getters and setters defined up front, so added properties and array index writes weren't noticed, and one needed Vue.set. Vue 3 uses proxies, which removed those limits.

### task
```vue
<script>
export default {
  data() {
    return { job: { title: 'Vue Developer' } };
  },
  methods: {
    locate() {
      this.job.city = 'Pune';
    },
  },
};
</script>

<template>
  <button @click="locate">Where?</button>
  <p>{{ job.title }} in {{ job.city || '?' }}</p>
</template>
```

What does the page show after a click, in Vue 2 and in Vue 3?

### choices
1. In both: **Vue Developer in Pune**
2. In both: **Vue Developer in ?**
3. Vue 2: **Vue Developer in Pune**, Vue 3: **Vue Developer in ?**
4. Vue 2: **Vue Developer in ?**, Vue 3: **Vue Developer in Pune**

### why
`city` didn't exist when Vue 2 prepared the object, so writing it told nobody. In Vue 3 the template had read `job.city` through a proxy, which notes the key even when it isn't there yet.

## step migrate
title: An old component under Vue 3
kind: code
lang: vue
check: script
minutes: 10

### concept
What breaks when a Vue 2 component runs in Vue 3, and how it is written now:

| Vue 2 | Vue 3 |
|---|---|
| `v-model` on a component: prop `value`, event `input` | prop `modelValue`, event `update:modelValue`, or `defineModel` |
| `:title.sync="x"` | `v-model:title="x"` |
| filters, `{{ date \| short }}` | a function or a computed. `\|` is now JavaScript's bitwise or |
| `beforeDestroy`, `destroyed` | `beforeUnmount`, `unmounted`. The old names are never called |
| `new Vue()` as an event bus, `$on`, `$off` | gone; a store, `provide`, or a small library (mitt) |
| `Vue.component`, `Vue.use` | on the app: `app.component`, `app.use` |
| `this.$listeners`, `.native` | part of `$attrs`; declare `emits` |
| Vuex, Vue CLI | Pinia, Vite |

The nasty ones are silent: a clean-up that never runs, a filter that shows 0.

A way for a large app: first Vue 2.7, which has `<script setup>` and the Composition API, then the **migration build** (`@vue/compat`), which runs old code in Vue 3 and warns about each use, then route by route. Changing to the Composition API is not part of it: the Options API may stay.

### interview
I'd migrate in steps: update to 2.7, replace libraries that have no Vue 3 version, move to Vite, then use the compat build and fix its warnings. The breaking changes I watch for are v-model's new names, filters, renamed destroy hooks, the event bus and the global API. Rewriting to script setup is optional, so I'd do it when I touch a component anyway, with tests around it first.

### task
`JobFinder.vue` and `SearchField.vue` come from a Vue 2 app. Under Vue 3 the field filters nothing, every title is shown as 0, and the clock runs on after the page is closed.

Bring both to Vue 3, best with `<script setup lang="ts">`. The checks only look at what they do:

- typing in the field filters the jobs; the field is used with `v-model`;
- titles are in capital letters: **VUE DEVELOPER**;
- `<p class="open">` counts the seconds the page has been open;
- after it is closed, no timer is left, and nothing warns on the way.

### hints
1. Three of the lines in the table above are in this code. Find each, and only then rewrite.
2. Let the field use defineModel and bind it to the input. In the finder turn data into refs, the filter into a plain function called in the template, and the hooks into onMounted and onUnmounted with the interval's id in a variable.

### why
Nothing in the old code was an error. It was ignored: an event nobody listened to, a hook nobody called. That is why a migration needs tests, or at least the compat build's warnings.

## step nuxt-hydration
title: "Nuxt: rendered twice"
kind: predict
minutes: 4
answer: 1

### concept
**Nuxt** is to Vue what Next.js is to React: pages from files (`app/pages/jobs/[id].vue`), server-side rendering, API routes in `server/api`, and components, composables and Vue's functions imported by themselves. This lab doesn't run it. Two short steps show the questions that come up.

With server-side rendering a page's setup runs **twice**: on the server, which sends ready HTML, and again in the browser, where Vue takes over that HTML (**hydration**). Both runs have to give the same. Unlike in Next.js, there are no server components by default: everything runs in both places.

What differs between the two runs, or exists only in the browser, belongs in `onMounted` or inside `<ClientOnly>`. State shared by components is made with `useState('key', () => …)`, which is sent along with the HTML. A `ref` at the top of a module is shared by all visitors on the server.

### interview
Nuxt is the full-stack framework for Vue, like Next.js for React, with file routing, server rendering and auto-imports. Setup runs on the server and again in the browser during hydration, so the output must be the same in both. Anything random, time-based or browser-only goes in onMounted or ClientOnly, otherwise there's a hydration mismatch.

### task
```vue
<!-- app/pages/index.vue, server-rendered -->
<script setup lang="ts">
const opened = new Date().toLocaleTimeString();
</script>

<template>
  <p>Opened at {{ opened }}</p>
</template>
```

What happens on the first visit?

### choices
1. Nothing special: the browser keeps the server's time
2. The server and the browser each make a time, they differ, and Vue warns of a hydration mismatch
3. An error on the server, because `Date` exists only in the browser
4. The time is missing until the page is clicked

### why
Setup ran on the server and, a moment later and perhaps in another time zone, in the browser. Vue expected its own text in the HTML and found another. Set the time in `onMounted`, show it in `<ClientOnly>`, or use Nuxt's `<NuxtTime>`.

## step nuxt-fetch
title: "Nuxt: one page, how many requests?"
kind: predict
minutes: 5
answer: 2

### concept
Nuxt has three ways to load data:

- `$fetch(url)`: only the request. For events, such as sending a form.
- `useFetch(url)`: for setup. It runs on the server, puts the answer into the page (the *payload*), and the browser takes it from there.
- `useAsyncData(key, fn)`: the same for any function, for example with an SDK.

```ts
const { data: jobs, status, error, refresh } = await useFetch('/api/jobs', {
  query: { q }, // a ref: loads again when it changes
});
```

The `await` holds the navigation until the data is there. With `lazy: true` the page opens at once, and you show a waiting state.

### interview
In Nuxt I load page data with useFetch or useAsyncData, because they run on the server and hand the result to the browser in the payload, so hydration doesn't repeat the request. Plain $fetch in setup would run twice. I use $fetch in event handlers, like submitting a form.

### task
```vue
<script setup lang="ts">
const jobs = await $fetch('/api/jobs');
const { data: company } = await useFetch('/api/company');
</script>
```

Somebody opens this server-rendered page by typing its address. How often is each API asked?

### choices
1. Each once
2. Each twice
3. `/api/jobs` twice, `/api/company` once
4. `/api/jobs` once, `/api/company` twice

### why
Setup ran on the server and in the browser. `$fetch` knows nothing about the first run and asked again; `useFetch` found its answer in the payload. Besides the extra load, the two answers of `$fetch` can differ, and then there is a hydration mismatch as well.
