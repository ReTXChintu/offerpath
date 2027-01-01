---
id: lifecycle
title: Lifecycle, the DOM, provide and inject
order: 7
minutes: 25
interviewWeight: 2
topics: [vue, vue lifecycle hooks, vue nexttick, vue template refs, vue provide inject]
---

## step order
title: Who is mounted first?
kind: predict
minutes: 5
answer: 1

### concept
| Hook | When | Use it for |
|---|---|---|
| (setup itself) | before anything is rendered | state, watchers, starting a request |
| `onMounted` | the component's DOM is on the page | measuring, focus, a chart library |
| `onUpdated` | after a re-render | rarely; a watcher says better what changed |
| `onBeforeUnmount`, `onUnmounted` | when it goes | clean-up |

`onMounted` is **not** "useEffect with an empty list" for loading data: a request can start in setup, without waiting for the DOM. With server-side rendering, setup runs on the server too and `onMounted` only in the browser. So `window` and `localStorage` belong in `onMounted`.

Register hooks before the first `await`. After it, Vue no longer knows which component is calling. (`<script setup>` repairs that for its own top-level `await`, but not inside your async functions.)

### interview
Setup runs first, then the DOM is created, then onMounted. For a parent and a child, setup goes from the outside in, and mounted from the inside out, so in the parent's onMounted the children's DOM is ready. Unmounting is similar: the parent begins, the children finish first. Browser-only code goes in onMounted, because it doesn't run during server-side rendering.

### task
```vue
<!-- Child.vue: logs 'child setup' in setup and 'child mounted' in onMounted -->

<!-- Parent.vue -->
<script setup lang="ts">
import { onMounted } from 'vue';
import Child from './Child.vue';

onMounted(() => console.log('parent mounted'));
console.log('parent setup');
</script>

<template><Child /></template>
```

In which order are the four lines logged?

### choices
1. parent setup, parent mounted, child setup, child mounted
2. parent setup, child setup, child mounted, parent mounted
3. child setup, child mounted, parent setup, parent mounted
4. parent setup, child setup, parent mounted, child mounted

### why
The parent's setup has to run first, because its template says that there is a child. The parent is mounted only when everything inside it is, so its line comes last. React's effects have the same order: children before parents.

## step cleanup
title: Leave nothing behind
kind: code
lang: vue
check: script
minutes: 6

### concept
Vue stops by itself what belongs to the component: its computeds, its watchers, its template's listeners. It can't know what you started **outside**: a listener on `window`, an interval, a socket, an observer. Those keep running, keep the component in memory, and write to state nobody shows.

```ts
let timer: ReturnType<typeof setInterval>;
onMounted(() => (timer = setInterval(tick, 1000)));
onUnmounted(() => clearInterval(timer));
```

Setting up and cleaning up are two places here, where `useEffect` has one. A composable brings them together again: `useIntervalFn` or `useEventListener` from VueUse, or your own few lines.

To remove a listener you need the **same function** you added.

### interview
Vue cleans up watchers, computeds and template listeners when a component is unmounted. Whatever I add myself, such as window listeners, intervals, sockets or observers, I remove in onUnmounted. I like to wrap the pair in a composable, so the setup and the clean-up are in one place and nobody forgets one half.

### task
`ConnectionBadge.vue` shows if the computer is online, and for how many seconds it has been in this state. It leaks.

- Keep what works: `online` and `offline` events on `window` change the text and start the seconds again.
- After the badge is gone, no listener and no interval of it is left.
- There is never more than one interval, however often the state changes.

### hints
1. Count what is started: listeners when the badge appears, and an interval. For which of them does somebody call the opposite?
2. Give the handler a name, so it can be removed. Clear the running interval before a new one is started, or start only one and only set the seconds back to 0. In onUnmounted remove both listeners and clear the interval.

### why
The check counted listeners and timers before, during and after. A leak like this is invisible on the page and shows up as a slow tab after an hour.

## step next-tick
title: The DOM comes a moment later
kind: code
lang: vue
check: script
minutes: 6

### concept
Vue doesn't change the page at once when you write a ref. It collects the changes and renders **once**, in a microtask:

```ts
count.value++;
count.value++; // one render, not two
p.value!.textContent; // still the old text!
await nextTick();
p.value!.textContent; // now the new one
```

To reach an element, use a **template ref**:

```vue
<script setup lang="ts">
const field = useTemplateRef('field'); // Vue 3.5
onMounted(() => field.value?.focus());
</script>
<template><input ref="field" /></template>
```

Before 3.5 it was a ref with the same name as the attribute: `const field = ref<HTMLInputElement | null>(null)`. You will see both. The value is `null` while the element doesn't exist, for example before mounting or behind a false `v-if`.

On a component, a template ref gives you only what the child allows with `defineExpose({ open })`.

### interview
Vue batches state changes and updates the DOM asynchronously in a microtask, so several changes cause one render. If I need the updated DOM, for example to focus a field that a v-if has just created, I await nextTick first. I get elements with useTemplateRef, or a ref of the same name in older code.

### task
In `EditableTitle.vue`, **Edit** shows an input instead of the title, but the cursor isn't in it, so people have to click again.

- After **Edit** the input has the focus, and its text is selected.
- **Enter** ends the editing, with the new title. **Escape** ends it with the old one.
- After both, the focus is on the **Edit** button again.

### hints
1. At the moment you set editing to true, is there an input? And in the moment you set it to false, is there a button?
2. Give the input and the button template refs. Make the functions async: change the state, await nextTick, then focus, and select for the input. Keep the typed text in a ref of its own, and copy it to the title only on Enter.

### why
The state was right all the time. Only the DOM needed a moment, and `nextTick` waited for exactly that, not for a guessed number of milliseconds.

## step provide-inject
title: Context, called provide and inject
kind: code
lang: vue
check: script
minutes: 8

### concept
```ts
// theme.ts
export const ThemeKey: InjectionKey<Ref<'dark' | 'light'>> = Symbol('theme');

// in an ancestor's setup
provide(ThemeKey, theme);

// in any component below
const theme = inject(ThemeKey); // Ref<…> | undefined
```

- `InjectionKey` carries the type from `provide` to `inject`. A plain string works too, without the type.
- Provide the **ref**, not `theme.value`. A value would be the one of that moment, for ever.
- No provider above: `inject` gives `undefined` and a warning. `inject(key, fallback)` gives a default.
- Unlike React's context, a change doesn't render every consumer again, only the components that read the ref. So there is no need to split contexts or to memoise the value.
- Provide `readonly(state)` and functions to change it, so consumers can't write to it from anywhere.

Usually the pair is hidden in a composable that gives a helpful error.

### interview
provide and inject are Vue's context: an ancestor provides a value under a typed InjectionKey, and any descendant injects it. I provide refs, so it stays reactive, make them readonly and add functions for changes. Only components that read the changed ref re-render, unlike React context. I use it for things tied to a part of the tree, like a form or tabs, and Pinia for global state.

### task
Finish the messages that pop up in a corner. In `messages.ts`:

- `provideMessages()` creates the list, provides it and returns `{ messages, show }`;
- `useMessages()` returns the same object in a component below. Without a provider it throws an Error with the text **useMessages needs a MessageArea above it**;
- `messages` can't be changed from outside, only with `show(text)`.

`MessageArea.vue` provides them, shows them as `<li>` elements, and has a slot for the app. `SaveButton.vue` shows the message **Saved** when it is clicked.

### hints
1. Two functions and one key between them. The area is the owner, the button only a user.
2. Make a typed key with a Symbol. provideMessages keeps the array in a ref, hands out a readonly version of it with the show function, and provides that object. useMessages injects it, throws when there is nothing, and returns it otherwise. The area renders the list and its default slot.

### why
The button knew neither the area nor its state, and two areas on one page didn't mix up their messages. And whoever uses the button without an area reads what is missing, instead of "undefined is not a function".
