---
id: components
title: Single-file components
order: 1
minutes: 14
interviewWeight: 3
topics: [vue, vue components, vue script setup, vue templates]
---

## concept
You know components, props, state and effects. This lab only teaches what Vue does **differently**, and why.

| React | Vue 3 |
|---|---|
| a function that returns JSX | a `.vue` file: `<script setup>`, `<template>`, `<style scoped>` |
| `useState` | `ref()`, `reactive()` |
| `useMemo` | `computed()` |
| `useEffect` | `watch()`, `watchEffect()`, `onMounted()`, each for its own job |
| callback props | emitted events |
| `children`, render props | slots, scoped slots |
| a controlled component | `v-model` |
| custom hooks | composables |
| context | `provide` and `inject` |
| Zustand, Redux | Pinia |
| React Router | Vue Router |

**What is real here.** You write real `.vue` files. Vue's own compiler (3.5) turns them into code, and Vue's language tools with TypeScript check your script **and your template**, as `vue-tsc` does in a project, a little stricter than a new project's settings. Real Vue, Vue Router and Pinia run the result in jsdom, a DOM without a screen. The checks look at the page, never at the text of your code.

**What is not.** There is no Vite, no dev server and no browser, so there is no layout, and `<style>` blocks are read but not applied. Several files share one editor, each after a line like `// ==== file: JobCard.vue ====`; keep those lines. The checks answer `fetch` themselves, and time is virtual, so a 300 ms debounce takes no time. In the testing lesson, `vitest` is Vitest's real `expect` and `vi` in a small runner of the lab's own.

So this lab teaches you to write and explain Vue. It is not experience of a production Vue app, and in an interview you should say which one you have.

## step first-component
title: State, bindings and events
kind: code
lang: vue
check: script
minutes: 8

### concept
```vue
<script setup lang="ts">
import { ref } from 'vue';

const count = ref(0);

function reset() {
  count.value = 0;
}
</script>

<template>
  <p class="total" :class="{ high: count > 9 }">{{ count }}</p>
  <button type="button" :disabled="count === 0" @click="reset">Reset</button>
  <button type="button" @click="count++">+</button>
</template>
```

- `<script setup>` is the component's setup function. Everything declared at its top level can be used in the template. There is no `return` and no `export`.
- `ref(0)` makes a box. In the script you read and write `count.value`; in the template Vue opens the box for you.
- `{{ }}` puts text on the page. It takes one expression, not a statement.
- `:disabled="…"` is short for `v-bind:disabled`. The value is JavaScript. Without the colon it is plain text.
- `@click="…"` is short for `v-on:click`: a function's name, or a short statement. Modifiers do small jobs: `@submit.prevent`, `@keydown.enter`.
- `:class` takes an object or an array, and is **added** to a plain `class`. So is `:style`.

A template may have several root elements, like a fragment. `<style scoped>` applies to this component's own elements only: the compiler adds an attribute such as `data-v-7ba5bd90` to them and to the selectors.

### interview
A Vue component is usually a single-file component: script setup for the logic, a template that is compiled to a render function, and optional scoped styles. State lives in refs. I read them with .value in the script, and the template unwraps them. Bindings start with a colon, events with an at sign. Because the template is compiled, Vue knows which parts can change and skips the static ones.

### task
Finish `SkillCard.vue`. It counts the years somebody has used a skill.

- `<h2>` shows the `skill`;
- the link goes to `/skills/` followed by the skill's name in lower case, `/skills/vue`;
- `<p>` shows **0 years**, and **1 year** in the singular;
- the button `.more` adds a year, `.less` takes one away, and `.less` is disabled at 0;
- from 3 years on, `<article>` has the class `strong`, and it keeps its class `card`.

### hints
1. Only one thing on this card changes by itself. Everything else on the page can be said with it, in the template.
2. Keep the years in a ref. Bind the link's address, the class and the disabled attribute with a colon, each to a short expression. In the template you use the ref without value.

### why
You changed one box, and Vue updated the text, the class and the attribute that read it. Nothing told Vue what to update: the template had read the ref, so Vue knew.

## step setup-once
title: What runs again?
kind: predict
minutes: 4
answer: 1

### concept
This is the difference that explains most of the others:

- A React component is a function that runs **again** for every render. Each run has its own variables, so you need hooks to remember things, and dependency lists.
- `<script setup>` runs **once** for each component instance, before its first render. Later only the **render function** made from the template runs again.

So in Vue there are no hook rules, no `useCallback`, and no stale closures over an old render's state. The price: an expression in the script is calculated once. What has to follow the state must be a `computed`, a watcher, a function that is called, or an expression in the template.

### interview
In React the whole component function runs on every render. In Vue, setup runs once per instance, and only the template's render function runs again when something it read has changed. So there are no dependency arrays, no rules about calling hooks in order, and handlers are never stale. In return I have to express derived values as computed, because a plain constant in setup is calculated only once.

### task
```vue
<script setup lang="ts">
import { ref } from 'vue';

console.log('setup');
const clicks = ref(0);
const label = `Clicked ${clicks.value} times`;
</script>

<template>
  <button type="button" @click="clicks++">{{ label }} ({{ clicks }})</button>
</template>
```

You click the button twice. What does it show, and how often was `setup` logged?

### choices
1. **Clicked 2 times (2)**, and `setup` three times
2. **Clicked 0 times (2)**, and `setup` once
3. **Clicked 2 times (2)**, and `setup` once
4. **Clicked 0 times (0)**, and `setup` once

### why
Setup ran once and made `label` a plain string, with the 0 of that moment in it. The template read `clicks`, so each click ran the render function again, and only the number in brackets followed. With `computed`, or with the text written in the template, both would.
