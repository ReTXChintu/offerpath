---
id: async
title: Async components, Suspense, KeepAlive
order: 11
minutes: 23
interviewWeight: 2
topics: [vue, vue async components, vue suspense, vue keep-alive]
---

## step async-component
title: A chart nobody may open
kind: code
lang: vue
check: script
minutes: 8

### concept
`defineAsyncComponent` is `React.lazy` with its waiting and its failing built in, so it needs no Suspense and no error boundary:

```ts
const CityMap = defineAsyncComponent({
  loader: () => import('./CityMap.vue'),
  loadingComponent: Spinner,
  delay: 200, // the default: no spinner for the first 200 ms
  errorComponent: MapFailed,
  timeout: 10_000,
  onError(error, retry, fail, attempts) {
    if (attempts <= 3) retry();
    else fail();
  },
});
```

The short form is `defineAsyncComponent(() => import('./CityMap.vue'))`.

- It loads when it is **rendered** for the first time. Behind a `v-if`, that is when somebody opens it.
- The `delay` is there for a reason: a spinner that flashes for 50 ms makes a page feel slower.
- `onError` can try again, which helps with a bad connection. In the end one of `retry` and `fail` has to be called, or the promise waits for ever.
- Use it for heavy parts of a page: an editor, a chart, a map, a dialog. For pages there are lazy routes.

### interview
defineAsyncComponent makes a component whose code is loaded the first time it is rendered. It takes a loading and an error component, a delay before the loading state is shown, a timeout, and an onError hook where I can retry. I use it for heavy parts like charts or editors behind a click, and lazy routes for whole pages.

### task
In `SalaryPage.vue` the chart is loaded with the page. Make `SalaryChart` an async component:

- its code is loaded only after a click on **Show the chart**, by `network.load`;
- if that takes longer than 200 ms, `Loading.vue` is shown;
- a failed load is tried **two** more times at once. If the third fails as well, `Failed.vue` is shown.

### hints
1. All of this is options of one function. For the retries: what do you know in the error hook, and which two things can you do?
2. Define the async component at the top of the script, with a loader function that calls network.load, the two small components, the delay, and an onError that retries while attempts is at most two and gives up after that.

### why
The page was complete without the chart's code. A short wait showed nothing, a longer one the spinner, and two lost connections in a row didn't bother the user at all.

## step suspense
title: One waiting state for several parts
kind: code
lang: vue
check: script
minutes: 7

### concept
In Vue a component may simply wait in its setup:

```vue
<script setup lang="ts">
const user = await getJson('/api/me'); // top-level await: an async setup
</script>
```

Such a component can only be shown inside a `<Suspense>`, which waits for **everything** async below it and shows a fallback meanwhile:

```vue
<Suspense>
  <Dashboard />
  <template #fallback><Spinner /></template>
</Suspense>
```

- Two async children side by side start together. One `await` after the other inside **one** component runs one after the other; use `Promise.all` there.
- Suspense doesn't handle errors. An ancestor does, with `onErrorCaptured`. Returning `false` stops the error there. This is Vue's error boundary, and it also hears errors from event handlers and watchers of the components below.
- After the first time, Suspense goes back to the fallback only if its root content is replaced, for example by a new `:key`.
- `<Suspense>` is still marked as experimental in the docs. Many teams use loading flags or TanStack Query instead; Nuxt is built on it.

### interview
A component with a top-level await has an async setup and needs a Suspense above it, which shows one fallback until all async descendants are ready. Errors aren't its job: I catch them with onErrorCaptured in an ancestor, and return false to stop them there. It avoids several spinners, but it is still experimental, so I also know the plain way with loading refs.

### task
`CompanyPanel` and `JobsPanel` wait for their data in setup. Both are given. Finish `Overview.vue`, which shows nothing today:

- **Loading…** in one `<p class="loading">`, until **both** panels are ready;
- if one of them fails: `<p class="failed">` with **Something went wrong**, instead of the panels, and a button **Try again** that loads both again.

### hints
1. Who waits, and who catches? They are two different tools, and both belong in the overview, not in the panels.
2. Put both panels in one element inside Suspense, with the loading text in the fallback slot. Keep a failed flag, set by onErrorCaptured, which returns false. Show the message or the Suspense depending on it: when the flag goes back to false, the Suspense and its panels are made again, and load again.

### why
The panels know nothing about loading states or failures, only about their data. The page decided once how waiting and failing look.

## step keep-alive
title: The tab that forgets, the tab that never stops
kind: code
lang: vue
check: script
minutes: 8

### concept
`<component :is="current" />` shows whichever component `current` holds. Changing it destroys the old one with its state. `<KeepAlive>` keeps it instead, off the page:

```vue
<KeepAlive :include="['SearchTab']" :max="5">
  <component :is="current" />
</KeepAlive>
```

React's counterpart is `<Activity>`. Around a router's page it is `<RouterView v-slot="{ Component }"><KeepAlive><component :is="Component" /></KeepAlive></RouterView>`.

A kept component isn't unmounted, so `onUnmounted` doesn't run when it is hidden. What should pause then has its own hooks:

- `onActivated`: at the first mount, and each time it comes back;
- `onDeactivated`: each time it is put away, and at the end.

The danger is just this: timers, sockets and listeners of a kept component go on, invisibly. Its data gets old, too.

### interview
KeepAlive caches component instances instead of destroying them when they're switched off, so tabs or pages keep their state and input. Kept components get activated and deactivated instead of mounted and unmounted, so polling and listeners have to be paused in onDeactivated. With include and max I limit what is kept, because each cached instance holds memory.

### task
`Tabs.vue` has a search tab and a news tab.

- What was typed in the search must still be there after a look at the news.
- `NewsTab` asks `/api/news` at once and then every 10 seconds, but **only while it is shown**. Coming back to it, it asks at once again.
- After `Tabs` is gone, nothing asks any more.

### hints
1. First make the tabs stay alive. Then look at the news: which of its hooks no longer runs when the tab is hidden?
2. Wrap the dynamic component in KeepAlive. In the news tab start the first request and the interval in onActivated, and clear the interval in onDeactivated, instead of the mounted pair.

### why
The fix for the first problem made the second one: a kept tab never stops by itself. The check counted the requests of the hidden tab, and there were none.
