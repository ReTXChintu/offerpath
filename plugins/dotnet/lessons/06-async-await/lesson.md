---
id: async-await
title: "async/await: Task vs Promise"
order: 6
minutes: 16
interviewWeight: 3
topics: [c#, async, await, task, task.whenall, cancellationtoken, cancellation, retry, async void]
---

## step when-all
title: Task.WhenAll runs calls in parallel
kind: code
lang: csharp
check: lib
minutes: 5

### concept
`Task<T>` is C#'s `Promise<T>`, and `async`/`await` work the same way:

| JavaScript | C# |
|---|---|
| `async function f(): Promise<number>` | `async Task<int> FAsync()` |
| `Promise<void>` | `Task` |
| `Promise.all([...])` | `await Task.WhenAll(tasks)` (returns an array of results) |
| `Promise.race([...])` | `await Task.WhenAny(tasks)` |
| `setTimeout` as a promise | `await Task.Delay(500)` |

The classic mistake is awaiting inside a loop: each call waits for the one before. Start all the tasks first, then await them together:

```csharp
var tasks = ids.Select(id => api.GetAsync(id));   // all started, none awaited
var results = await Task.WhenAll(tasks);          // wait for all of them
```

Two more rules interviewers ask about: never block on async code with `.Result` or `.Wait()` (it wastes a thread and can deadlock in old ASP.NET and UI apps), and avoid `async void` except for event handlers (nobody can await it or catch its exceptions).

### interview
A Task is like a Promise: async methods return Task or Task of T, and await frees the thread while the I/O runs. For independent calls I start them all and await Task.WhenAll, so the total time is the slowest call instead of the sum. I never block on async code with .Result or .Wait, and I avoid async void except for event handlers.

### task
`TotalAsync(api, symbols, ct)` gets all the prices **in parallel** and returns their sum. (The check uses a fake API where each call takes 300 ms: five calls one after another take 1.5 s, and the check allows about 0.9 s.)

### hints
1. Turn each symbol into a started task with Select, passing the cancellation token along, without awaiting inside the lambda.
2. Await Task.WhenAll on those tasks: it gives you an array of prices, and arrays have Sum.

## step timeout-and-cancellation
title: A timeout with CancellationToken
kind: code
lang: csharp
check: lib
minutes: 5

### concept
.NET cancels work with a **`CancellationToken`**, like an `AbortSignal` in JavaScript. A `CancellationTokenSource` makes the token and can cancel it after a time:

```csharp
using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(2));
try
{
    var data = await http.GetStringAsync(url, cts.Token);   // pass the token down
}
catch (OperationCanceledException)
{
    // it took too long (TaskCanceledException is a subclass)
}
```

The token only works if every async call below **passes it on**. In ASP.NET Core, an endpoint can take a `CancellationToken` parameter: it is cancelled when the client disconnects.

### interview
Cancellation in .NET is cooperative: I create a CancellationTokenSource, with a timeout if I need one, and pass its token down through every async call. When it is cancelled, the call throws OperationCanceledException, which I catch where I can do something useful. In ASP.NET Core I accept the request's token so work stops when the client goes away.

### task
`PriceOrNullAsync(api, symbol, timeout)` returns the price, or `null` if the call takes longer than `timeout`. Use a `CancellationTokenSource` with the timeout, pass its token to the API, and catch `OperationCanceledException`.

### hints
1. Create the CancellationTokenSource with the timeout in a using declaration, and give its Token to GetPriceAsync.
2. Put the await in a try block and return null from a catch for OperationCanceledException.

## step retry
title: A generic retry helper
kind: code
lang: csharp
check: lib
minutes: 5

### concept
A **generic method** has its own type parameter: `Task<T> RetryAsync<T>(Func<Task<T>> action, int attempts)` works for any result type. `Func<Task<T>>` is "a function with no arguments that returns a `Task<T>`", like `() => Promise<T>` in TypeScript.

Retrying is a loop around `try`/`catch`. The last attempt should let its exception out unchanged, so the caller sees the real error. In real apps the **Polly** library (and `Microsoft.Extensions.Http.Resilience`) does retries with backoff for HTTP calls.

### interview
I write a retry as a loop around try and catch that re-throws the last exception so the caller sees the real error. In production I use Polly or the resilience handlers on HttpClient, with exponential backoff and jitter, and only retry operations that are safe to repeat.

### task
`RetryAsync<T>(action, attempts)` calls `action()` up to `attempts` times and returns the first successful result. If every attempt throws, the exception of the **last** attempt comes out.

### hints
1. Loop for all attempts but the last one, awaiting the action inside a try and returning its result; the catch just lets the loop go on.
2. After the loop, await the action once more outside any try, so its exception goes to the caller as it is.
