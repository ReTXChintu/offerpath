---
id: rxjs
title: RxJS for Angular
order: 7
minutes: 28
interviewWeight: 3
topics: [angular, rxjs, rxjs operators, angular observables, rxjs switchmap, angular async pipe]
---

## step cold
title: An observable is not a promise
kind: predict
minutes: 4
answer: 1

### concept
| | Promise | Observable |
|---|---|---|
| Starts | when it is created | when somebody **subscribes** |
| Values | one | none, one or many |
| Two readers | share the result | each starts the work **again** (unless it is shared) |
| Stopping | not possible | `unsubscribe()` |

An observable is a recipe. `subscribe` cooks it:

```ts
const jobs$ = this.http.get<Job[]>('/api/jobs'); // no request yet
const subscription = jobs$.subscribe({
  next: (jobs) => …,
  error: (err) => …, // an error ends it
  complete: () => …,
});
subscription.unsubscribe(); // an HTTP request that is still running is aborted
```

- `HttpClient` returns such **cold** observables. A `Subject` is **hot**: it speaks whether anybody listens or not. A `BehaviorSubject` also keeps its last value for newcomers.
- Operators in `pipe(…)` make a new observable; the old one doesn't change.
- `firstValueFrom(jobs$)` gives a promise. `toSignal(jobs$)` gives a signal.
- `shareReplay({ bufferSize: 1, refCount: true })` lets several subscribers share one execution.

The `$` at the end of a name is only a custom.

### interview
A promise is one value that is already on its way. An observable is lazy: nothing happens until somebody subscribes, it can give many values, and unsubscribing cancels the work, which for HttpClient aborts the request. It also runs once per subscriber, so two subscriptions mean two requests unless I share it.

### task
```ts
export class JobsPage {
  private readonly http = inject(HttpClient);

  load() {
    const jobs$ = this.http.get<Job[]>('/api/jobs');
    const titles$ = jobs$.pipe(map((jobs) => jobs.map((job) => job.title)));

    jobs$.subscribe((jobs) => this.jobs.set(jobs));
    titles$.subscribe((titles) => this.titles.set(titles));

    this.http.delete('/api/drafts');
  }
}
```

`load()` runs once. Which requests are sent?

### choices
1. One `GET` and one `DELETE`
2. Two `GET`s, no `DELETE`
3. Two `GET`s and one `DELETE`
4. One `GET`, no `DELETE`

### why
`titles$` is a recipe built on the recipe `jobs$`, so each subscription sends its own GET. Nobody subscribed to the DELETE, so it was never sent. That one is a real bug you will meet: "the delete button does nothing".

## step typeahead
title: A search box that never shows a stale answer
kind: code
lang: typescript
check: script
minutes: 7

### concept
You know this race from React: the user types `a`, then `an`, and the answer for `a` comes last and wins. There you need an `ignore` flag or an `AbortController`. In RxJS it is one pipe:

```ts
private readonly terms = new Subject<string>();

readonly cities = toSignal(
  this.terms.pipe(
    debounceTime(300),       // wait for a pause of 300 ms
    distinctUntilChanged(),  // the same text again? do nothing
    switchMap((term) => this.api.find(term)), // a new term drops the old request
  ),
  { initialValue: [] },
);
```

`switchMap` subscribes to the inner observable, and **unsubscribes** from the one before. With `HttpClient` that aborts the old request, so its answer can never arrive.

`toSignal` subscribes now and unsubscribes when the component is destroyed. Until the first value it is `undefined`, so give an `initialValue`. The other way there is `toObservable(signal)`.

### interview
A typeahead is debounceTime, distinctUntilChanged and switchMap. The debounce saves requests while the user types, distinct skips a repeated term, and switchMap cancels the previous request, so an old answer can't overwrite a newer one. I turn the result into a signal with toSignal, which also takes care of unsubscribing.

### task
`JobSearch` sends a request for every key and shows whichever answer comes last. Rebuild `results` so that

- a request goes out 300 ms after the last key;
- typing a letter and removing it again within that time sends nothing new;
- a newer search cancels the request before it.

`JobsApi` is given.

### hints
1. The component subscribes inside the event handler, once for each key. Where should the keys go instead, so that one pipe sees them all?
2. Keep a Subject of strings, and let the input event push the text into it. Build results from it with toSignal: debounce by 300, skip repeats, then switchMap to the API's search, with an empty list as the initial value.

### why
There is one subscription for the life of the component, and the keys are only its input. The check answered the requests in the wrong order on purpose. The first one was already cancelled.

## step flattening
title: switchMap, mergeMap, concatMap, exhaustMap
kind: code
lang: typescript
check: script
minutes: 7

### concept
All four turn each outer value into an inner observable. They differ in what happens when a new value comes **while the last one is still running**:

| Operator | A new value while busy | Use it for |
|---|---|---|
| `switchMap` | drops the old one, starts the new | reading: search, route parameters |
| `mergeMap` | runs both, answers in any order | independent work, such as uploads |
| `concatMap` | waits in a queue | writes that must happen in order |
| `exhaustMap` | ignores the new one | submit, login, refresh: no double click |

The dangerous one is `switchMap` on **writes**. Unsubscribing aborts the request in the browser, but the server may have done the work already, or half of it. You no longer hear about it.

`mergeMap(fn, 3)` takes a limit: at most three at the same time.

### interview
The question is what should happen to a new value while the previous one is still running. switchMap cancels the old one, so it's for reads like search. concatMap queues, for writes whose order matters. exhaustMap ignores new ones, for submit buttons. mergeMap runs all in parallel. I don't use switchMap for saving, because cancelling a write doesn't undo it on the server.

### task
`Board` uses `mergeMap` twice, and both places are wrong:

- **Send application**: a double click sends the application twice. While one is on its way, more clicks must do nothing. Afterwards the button works again.
- **Moving a card** saves its new column. When a card is moved three times quickly, the saves overtake each other and the server ends with an older column. Every move must be saved, one after the other.

### hints
1. For each of the two ask: a new click while the last request is still running, should it cancel, wait, or be ignored?
2. The send button wants the operator that ignores clicks while it is busy. The moves want the one that queues them.

### why
The same two lines of code, and the only decision was what happens to the second value. In an interview, say that decision first, and the operator's name after it.

## step unsubscribe
title: Stop listening
kind: code
lang: typescript
check: script
minutes: 5

### concept
A subscription lives until the observable completes or you end it. An HTTP request completes by itself. `interval`, a `Subject`, `valueChanges` or a socket don't: they go on after the component is gone, keep it in memory and work for nobody. It is the clean-up function you know from `useEffect`.

```ts
constructor() {
  this.prices.updates$
    .pipe(map(toEuro), takeUntilDestroyed())
    .subscribe((price) => this.price.set(price));
}
```

- `takeUntilDestroyed()` needs an injection context (a constructor or a field). Anywhere else hand it a `DestroyRef`: `takeUntilDestroyed(this.destroyRef)`.
- Put it **last** in the pipe. An operator after it, such as `switchMap`, could keep an inner subscription alive.
- `toSignal` and the `async` pipe unsubscribe by themselves, so they need nothing.
- For anything that isn't RxJS: `inject(DestroyRef).onDestroy(() => …)`.

In older code you will see a `destroy$` Subject with `takeUntil(this.destroy$)` and an `ngOnDestroy` that calls `next()` and `complete()`, or a list of subscriptions. It does the same.

### interview
I first try not to subscribe by hand: toSignal and the async pipe clean up themselves. Where I do subscribe to something that doesn't complete, takeUntilDestroyed goes last in the pipe, with a DestroyRef if I'm outside the constructor. HTTP calls complete on their own, but cancelling them on destroy still saves work.

### task
`InterviewCountdown` asks `Clock` for the time every second. When the user leaves the page, it goes on asking. And because `watch()` runs on a button, every click adds one more timer.

- Stop when the component is destroyed.
- At most one subscription at a time: a second click on **Start** starts over.

### hints
1. Two separate questions: what ends it when the component goes, and what ends it when the button is pressed again? The second one is what one of the four flattening operators does.
2. Either turn the clicks into a Subject, switchMap each to an interval and subscribe once in the constructor with takeUntilDestroyed. Or keep the subscription in a field, unsubscribe it before starting again, and pass a DestroyRef to takeUntilDestroyed, because a click handler is no injection context.

### why
The checks counted how often the clock was asked: once a second after two clicks, and never again once the component was destroyed.

## step async-pipe
title: One async pipe too many
kind: code
lang: typescript
check: script
minutes: 5

### concept
The `async` pipe subscribes in the template, gives the latest value, marks the component to be checked, and unsubscribes at the end:

```html
<p>{{ (user$ | async)?.name }}</p>
```

It is everywhere in code from before signals. Two things to know:

- before the first value it gives `null`, which is why the `?.` is there;
- **each `async` is a subscription of its own**. Three of them on one HTTP observable are three requests, and three answers that may differ.

Three repairs:

```html
@if (user$ | async; as user) { … {{ user.name }} … {{ user.email }} … }
```

```ts
readonly user = toSignal(this.user$); // one subscription, read as often as you like
readonly user$ = this.api.user().pipe(shareReplay({ bufferSize: 1, refCount: true }));
```

### interview
The async pipe subscribes, marks the component for check and unsubscribes when it is destroyed, so it fits OnPush well. Its trap is that every use is a separate subscription: with HttpClient, two async pipes are two requests. I subscribe once with @if … as, share the stream, or use toSignal.

### task
`CompanyPage` shows one company and asks the server for it again and again: each `async` sends a request. Send one, and keep the page as it is: **Loading…** until the company is there, then its name, city and number of jobs.

### hints
1. Count the async pipes. How can the template read the value three times with one subscription?
2. The shortest way: make company a signal with toSignal, and read it in the if block with a name for the result. Or keep the observable and one async pipe in the if block, with as.

### why
One subscription, one request, and all three places show the same answer.
