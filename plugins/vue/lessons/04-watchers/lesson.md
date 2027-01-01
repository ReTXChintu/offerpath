---
id: watchers
title: "Watchers, and when to use none"
order: 4
minutes: 19
interviewWeight: 3
topics: [vue, vue watch, vue watcheffect, vue watchers]
---

## step watch
title: Load again when the id changes
kind: code
lang: vue
check: script
minutes: 8

### concept
`watch` runs a function after a source has changed:

```ts
watch(query, (now, before) => save(now)); // a ref
watch(() => props.userId, load); // a getter, for a property
watch([city, () => filter.years], ([city, years]) => {}); // several
```

- The source is a ref, a getter or a reactive object, **not a value**. `watch(props.userId, …)` hands over a plain number. TypeScript refuses it.
- It does **not** run at the start. `{ immediate: true }` changes that. This is the difference to `useEffect` that people trip over.
- A ref with an object in it is watched for a new object, not for changes inside. `{ deep: true }` looks inside, and costs a walk through all of it.
- It runs before the component's next render. `{ flush: 'post' }` runs it after, when you need the updated DOM. Several changes in one go give one run.

The clean-up, which `useEffect` returns, is a parameter here. It runs before the next run, and when the component goes:

```ts
watch(room, (room, _before, onCleanup) => {
  const socket = connect(room);
  onCleanup(() => socket.close());
}, { immediate: true });
```

Since 3.5 there is also `onWatcherCleanup()`, to be called before any `await`.

A request without a clean-up is the bug you know from React: the slow answer to the **old** question arrives last and wins.

### interview
watch takes an explicit source, a ref or a getter, and runs lazily after it has changed, with the new and the old value. For a request that depends on a prop I watch a getter of that prop with immediate, and in the clean-up I abort the old request, so a late answer can't overwrite a newer one. The most common mistake is to pass a prop's value instead of a getter.

### task
`JobDetails` loads its job once, when it is mounted. The parent then gives it another `id`, and the old job stays.

- Load `/api/jobs/<id>` at the start and for every new `id`.
- While a request runs, `<p>` says **Loading…**; then it shows the job's title. When the answer isn't ok: **Could not load job 7**.
- A late answer to an older request must never be shown. Cancel the older request.

### hints
1. What does the request depend on? That is the source. And who should end the request for the old id: the moment a new one starts.
2. Watch a getter of the id, with immediate. In the callback make an AbortController, register its abort as the clean-up, clear the title and the error, and pass the signal to fetch. In the catch, do nothing if the signal was aborted.

### why
The clean-up of the old run happened before the new run started, so two requests were never fighting for the same place on the page.

## step watch-effect
title: What does watchEffect follow?
kind: predict
minutes: 5
answer: 1

### concept
`watchEffect` has no source. It runs at once and follows whatever it **reads while it runs**:

```ts
watchEffect(() => {
  document.title = `${unread.value} new messages`;
});
```

| | `watch` | `watchEffect` |
|---|---|---|
| dependencies | you name them | everything it reads |
| at the start | no, unless `immediate` | yes |
| old value | yes | no |

"While it runs" ends at the first `await`. What is read later, or in a timer, is not followed. And a branch that wasn't taken isn't either.

Use `watchEffect` when it reads several things and you want all of them. Use `watch` when only one of them should start it.

### interview
watch has explicit sources, is lazy and gives me the old value. watchEffect runs immediately and tracks whatever it reads synchronously, so nothing after an await is tracked. I use watchEffect for simple syncing with several dependencies, and watch when I want to control exactly what triggers it or need the previous value.

### task
```ts
const id = ref(1);
const language = ref('en');

watchEffect(async () => {
  console.log(`load ${id.value}`);
  const job = await loadJob();
  console.log(`show in ${language.value}`);
});
```

After everything has settled, somebody sets `language.value = 'de'`. Later somebody sets `id.value = 2`. What is logged in total?

### choices
1. load 1, show in en, load 1, show in de, load 2, show in de
2. load 1, show in en, load 2, show in de
3. load 2, show in de
4. load 1, show in en, show in de, load 2, show in de

### why
`language` was read after the `await`, when Vue had stopped listening, so its change started nothing. The change of `id` ran the whole function again, and then the new language was read as well. To follow both, read `language.value` into a variable before the `await`.

## step no-watcher
title: The watcher you don't need
kind: code
lang: typescript
check: script
minutes: 6

### concept
A watcher that **copies** state into other state is the most frequent finding in Vue reviews:

```ts
watch([price, amount], () => { total.value = price.value * amount.value; });
```

It is wrong for the reason you know from `useEffect`. The watcher runs **later**, so for a moment `total` belongs to the old price. And the reader has to find out who writes `total`.

| You want to | Use |
|---|---|
| a value that follows from others | `computed` |
| do something because the user clicked | the event handler |
| talk to the world outside: a request, storage, a title | `watch`, `watchEffect` |

A computed can also be **written**, when it is another view of the same state:

```ts
const fullName = computed({
  get: () => `${first.value} ${last.value}`,
  set: (name) => ([first.value, last.value] = name.split(' ')),
});
```

That is made for `v-model`, for example on a "select all" box.

### interview
If a watcher only sets other state, I replace it by a computed. A computed is right immediately, while a watcher runs later, so for a moment two values contradict each other. If the derived value can also be edited, I use a computed with a getter and a setter. Watchers stay for side effects: requests, storage, or a library outside Vue.

### task
`usePicks` keeps `count` and `allPicked` up to date with two watchers. Right after a pick both are still the old values.

Remove the watchers:

- `count` (how many are picked) and `allPicked` are right **immediately** after a change;
- `allPicked` can be written, for a "select all" box: `true` picks all jobs, `false` none;
- without any jobs, `allPicked` is `false`.

### hints
1. Both values can be calculated from the list at any time, so neither has to be stored.
2. Make count a computed over the list. Make allPicked a computed with a getter that checks every job and a setter that gives every job the new value. Mind the empty list, for which "every" says yes.

### why
There is one piece of state left: which jobs are picked. The two others are questions about it, and one of them can also be answered backwards.
