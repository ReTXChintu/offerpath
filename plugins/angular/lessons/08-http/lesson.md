---
id: http
title: "HttpClient, errors and interceptors"
order: 8
minutes: 20
interviewWeight: 3
topics: [angular, angular httpclient, angular http interceptor, angular error handling, angular httpresource]
---

## step states
title: Loading, error, and trying again
kind: code
lang: typescript
check: script
minutes: 7

### concept
`HttpClient` parses JSON, treats every status outside 200–299 as an **error**, and returns an observable:

```ts
this.http.get<Job[]>('/api/jobs', { params: { page: 2 } });
this.http.post<Job>('/api/jobs', { title: 'QA' });
```

The type in `get<Job[]>` is a promise **you** make to the compiler. Nothing checks the answer at run time.

The trap is where the error is caught. **An error ends an observable**, and in a chain it ends the outer one:

```ts
terms.pipe(switchMap((t) => this.api.find(t)), catchError(() => of([])))
//    one failed request, and the search box is dead

terms.pipe(switchMap((t) => this.api.find(t).pipe(catchError(() => of([])))))
//    only that request ends; the next term is served
```

A good way to model the page is one state, not three booleans:

```ts
type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; jobs: Job[] };
```

`startWith({ kind: 'loading' })` inside the `switchMap` gives the loading state for every new request. For reads, `retry({ count: 2, delay: 1000 })` before the `catchError` tries again.

### interview
An error terminates the observable, so I catch it on the inner request, inside switchMap, and turn it into a value. If I catch it on the outer stream, one failed request kills the whole feature. I map the result to one state with loading, error and ready, and retry only reads, with a delay.

### task
After one failed request the **Refresh** button of `JobList` does nothing any more, and there is no sign that it is loading. Rebuild `state`, so that each click on Refresh (and the start)

- shows **Loading…** first,
- then the jobs, or **Could not load the jobs**,
- and works again after an error.

### hints
1. The catch stands at the end of the outer pipe. Which observable does the error end there, and which one should it end?
2. Inside the switchMap give the request its own pipe: map the jobs to a ready state, catch the error with an error state, and start with a loading state. The outer pipe keeps nothing but the switchMap.

### why
The failed request ended only itself. The outer stream saw an ordinary value, the error state, and stayed alive for the next click.

## step interceptor
title: The token, on every request to our API
kind: code
lang: typescript
check: script
minutes: 7

### concept
An interceptor is middleware for `HttpClient`, like an Axios interceptor:

```ts
export const timing: HttpInterceptorFn = (req, next) => {
  const started = performance.now();
  return next(req).pipe(finalize(() => log(req.url, performance.now() - started)));
};

provideHttpClient(withInterceptors([timing, auth]));
```

- They run in the order of the list on the way out, and in reverse on the way back.
- A request is **immutable**: change it with `req.clone({ setHeaders: { … } })`.
- `next(req)` is an observable. After it you `tap`, `map`, `retry` or `catchError`.
- `inject()` works in the function itself, not in the callbacks of the pipe.
- Rethrow an error you only wanted to see: `throwError(() => err)`. Otherwise the caller gets a success with nothing in it.

Older code has **class** interceptors: `implements HttpInterceptor`, provided with the token `HTTP_INTERCEPTORS` and `multi: true`.

Two mistakes that get noticed in reviews: sending your token to **other hosts**, and showing a login page for *every* error.

### interview
Interceptors are functions that take the request and next, registered with withInterceptors. I use them for the auth header, logging, and one place for a 401. Requests are immutable, so I clone. I send the token only to our own API, and I rethrow errors, so the caller can still show its own message.

### task
Write `authInterceptor`:

- requests to `/api/…` get the header `Authorization: Bearer <token>` if `Session` has a token;
- requests to other addresses never get it;
- on a **401** from our API call `session.expire()`. The caller must still get the error;
- other errors just pass through.

### hints
1. Two parts: what happens to the request before next, and what happens to an error after it. Which requests does each part apply to?
2. Get the session with inject at the top. If the address doesn't start with the API's path, return next with the request as it is. Otherwise clone it with the header when there is a token, and pipe the result of next through catchError: on status 401 expire the session, and in any case throw the same error again.

### why
No service has to think about tokens any more, and there is one place that knows what a 401 means. The error reached the caller too, so a page can still say what went wrong.

## step http-resource
title: Load by signal with httpResource
kind: code
lang: typescript
check: script
minutes: 6

### concept
React has TanStack Query or a `useFetch`. Angular has `httpResource`, stable since version 22: a request that depends on signals, with its state as signals.

```ts
readonly userId = signal(1);
readonly user = httpResource<User>(() => `/api/users/${this.userId()}`);
```

```html
@if (user.isLoading()) { … }
@else if (user.error()) { … }
@else if (user.hasValue()) { {{ user.value().name }} }
```

- It sends a request at once and again whenever a signal it read changes, and **cancels** the one before.
- Return `undefined` instead of an address, and there is no request: "nothing chosen yet".
- `reload()` asks again. `value` is writable, for an optimistic change.
- In the error state, reading `value()` **throws**. So ask `hasValue()` first.
- It goes through `HttpClient`, interceptors and all.

It is for **reading**. Use `HttpClient` with `exhaustMap` or `concatMap` for writes, and RxJS where you need more than "the newest wins".

`resource({ params, loader })` is the same for any promise, and `rxResource` for an observable. There is no shared cache between components, as TanStack Query has. Put the resource in a service if several components need it.

### interview
httpResource ties a GET request to signals: when a signal in the URL changes, it cancels the old request and loads again, and I read value, isLoading and error as signals. That replaces the effect-plus-subscribe pattern for loading. I use it only for reads, and check hasValue before I read the value.

### task
`JobDetails` loads in an `effect`: two quick changes of `jobId` can end with the wrong job, and errors are ignored. Load with `httpResource`:

- no `jobId` (it is `null`): **Pick a job**, and no request;
- while loading: **Loading…**;
- an error: **Not available**, and a **Retry** button that loads again;
- otherwise the job's title in the `<h2>`.

### hints
1. The address depends on jobId, and there are moments without an address. What may the function of the resource return then?
2. Give httpResource a function that returns undefined for null and otherwise the address with the id. In the template ask in this order: no id, loading, error, value. The retry button calls the resource's reload.

### why
There is no effect, no subscription and no flag for a stale answer. The request belongs to the signal, so the old one was cancelled when the id changed.
