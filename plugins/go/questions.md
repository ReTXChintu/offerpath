# Go interview questions

Short model answers. Say them in your own words. You learned this in practice exercises: if someone asks about Go in production, say what you have really done, and then show that you know the subject.

### 1. How does Go's concurrency differ from Node's event loop?
Node runs JavaScript on one thread and never blocks it for I/O; callbacks and promises continue later on the same thread. Go has goroutines, very light threads that the runtime spreads over all cores. A goroutine may simply block on I/O, because the scheduler puts it aside and runs another one. So Go code reads like blocking code, CPU work doesn't stop other requests, and in return shared data needs locks or channels, because goroutines really run at the same time.

### 2. What is a goroutine, and how is it different from an operating system thread?
A function that runs concurrently, started with the word `go`. It begins with a stack of about 2 KB that grows when needed, while a thread reserves far more. The Go runtime multiplexes many goroutines onto few threads (as many run at once as `GOMAXPROCS` allows), so switching is cheap and a hundred thousand of them are fine. Nobody can kill one from outside: it has to return.

### 3. Buffered or unbuffered channel?
On an unbuffered channel the send waits until someone receives, so it also synchronises the two. A buffered one accepts values without a receiver until it is full. I take unbuffered as the default, and a buffer when I have a reason for its size: a bounded queue, or one place per sender so that nobody stays blocked after an early return.

### 4. What happens when you send to, receive from, or close a closed or nil channel?
Closed: a send panics, a second close panics, a receive gives what is left in the buffer and then the zero value at once with `ok` false. Nil: send and receive block for ever, close panics. That a receive from a closed channel never blocks makes closing a broadcast to all receivers, and a nil channel switches off a case in a `select`.

### 5. Scenario: the memory of your Go service grows for days until it is restarted. How do you look for the reason?
First I look at whether the number of goroutines grows too, with `runtime.NumGoroutine` or the metrics. If it does, it's a goroutine leak, and the pprof goroutine profile shows where thousands of them are blocked: typically a send on a channel nobody reads after a timeout, or a loop without `ctx.Done()`. If not, I compare two heap profiles taken some time apart. The usual suspects are a map used as a cache without a limit, and small slices that keep a large array alive. Response bodies that are never closed also leak connections.

### 6. How do you prevent goroutine leaks?
For every `go` I ask how this goroutine ends. It gets a context and selects on `Done`, the sender closes the channel it ranges over, and a channel for results has room for every sender when the reader may leave early. In tests, `testing/synctest` fails when goroutines are left over.

### 7. What is a data race, and how do you find one?
Two goroutines use the same memory, at least one writes, and nothing orders the accesses. The result is undefined in practice: lost updates, half-written values, or `fatal error: concurrent map writes`. I run the tests with `-race` in CI. It reports only what really happens in the run, without false alarms, so the tests must use the code from several goroutines. It doesn't find logical races such as check-then-act with two locked calls.

### 8. Mutex or channel?
A mutex to protect state: a map, a counter, a cache. A channel to hand over work or ownership, to signal, or to limit. A counter behind a channel is more code and slower than a mutex. The proverb "share memory by communicating" is about design, not a ban on `sync`.

### 9. Explain slices: length, capacity, and what append does.
A slice is a small header with a pointer to an array, a length and a capacity. Append writes in place when there is capacity left and otherwise copies into a bigger array, so I always assign its result. Two slices of one array can overwrite each other through append. To prevent it I clone, or limit the capacity with `s[a:b:b]`.

### 10. Scenario: a function appends to a slice it got as a parameter, and the caller sometimes sees the change and sometimes doesn't. Why?
The function gets a copy of the header with the same array. When there is room, append writes into the shared array, though the caller's length stays the same, so it only shows when the caller looks past its length or has another slice of this array. When there is no room, the function gets a new array and the caller sees nothing. The fix is to return the new slice, as `append` itself does, and to clone when the caller's data must not change.

### 11. When do you use a pointer receiver?
When the method changes the struct, when the struct is large, or when it holds something that must not be copied, such as a mutex. And if one method has a pointer receiver, I give it to all of them. One consequence: only the pointer type then has these methods in its method set, so `Store{}` doesn't satisfy an interface that `*Store` does.

### 12. How do interfaces work in Go, and where do you declare them?
A type satisfies an interface by having its methods; nothing is declared. I define the interface in the package that uses it, with only the methods it calls, and return concrete types. That makes fakes in tests trivial. I don't write one for every struct in advance.

### 13. Why can an error be not nil although nothing went wrong?
An interface value is a pair of type and value, and it is nil only when both are missing. If a function declares `var e *MyError` and returns it as `error`, the pair is `(*MyError, nil)`, so `err != nil` is true. I declare the result as `error` and return a literal `nil`.

### 14. How do you handle errors? What do %w, errors.Is and errors.As do?
I check each error where it happens, add what I was doing with `fmt.Errorf("load user %d: %w", id, err)`, and return it. `%w` keeps the original inside. `errors.Is` looks for a known value in the chain, `errors.As` for a type, and gives me its fields. I log once, at the top, and turn errors into status codes there.

### 15. Scenario: your server has a middleware with recover, and still one bad request ends the whole process. How?
`recover` works only in a deferred function and only for its own goroutine. The handler, or a library, started a goroutine for the request, and the panic happened in there, so no recover of the handler's goroutine could catch it, and an unrecovered panic ends the program. Each goroutine I start needs its own recover at its top, or goes through a helper that adds one and turns the panic into an error. In general a panic is for programmer mistakes, not for expected failures; I recover at borders, and log the stack so the mistake gets repaired.

### 16. Scenario: a handler calls three services, and one is slow. What do you do?
I call them at the same time with the request's context, give each a timeout with `context.WithTimeout`, and decide which are required. When a required one fails, I return at once and the deferred cancel stops the others. An optional one that is too slow is left out, and the page comes without it. errgroup does the bookkeeping. If the service stays slow, a circuit breaker and a cached value are the next step.

### 17. What is context for, and what doesn't belong in it?
It carries cancellation, a deadline and request data through a call chain, as the first parameter. The HTTP server cancels the request's context when the client disconnects. In it belong a request id, a trace or the authenticated user; not optional parameters or a database handle. And cancelling is cooperative: code that never looks at the context isn't stopped.

### 18. What does `defer` do, and what is the trap in a loop?
It runs a call when the surrounding function returns, on every path, last in first out. The arguments are evaluated at the defer statement. In a loop, all the deferred calls wait for the end of the function, so files or connections pile up. I move the body of the loop into its own function.

### 19. Scenario: you deploy a new version, and some users get connection errors. What is missing?
A graceful shutdown. On SIGTERM the process has to stop accepting, let running requests finish with `srv.Shutdown` and a fresh context with a grace period, and then drain the workers and close the database. Common mistakes are that `main` returns as soon as `Serve` returns, or that the already cancelled context is used for `Shutdown`. In Kubernetes I also wait a few seconds before I stop, so the endpoint is taken out of the load balancer first.

### 20. Scenario: a partner's API hangs, and soon your own service answers nobody any more. What is missing?
Timeouts. `http.DefaultClient` has none, so every request that calls the partner waits for ever and keeps its goroutine, memory and connection. I use one client for all requests with `Timeout` set, or a context with a deadline per call, and close every response body so that connections are reused. My own server needs limits too: `ReadHeaderTimeout`, `IdleTimeout` and a limit for the handlers. If the partner stays down, a circuit breaker and a limit on how many calls may wait keep the rest of the service healthy.

### 21. Scenario: under load your service uses more and more memory and answers more slowly. Every request starts a goroutine that resizes an image. What do you change?
I put a limit on it: a fixed pool of workers, about one per core because the work is CPU-bound, with a bounded queue in front. When the queue is full, the API answers 503 with Retry-After instead of accepting work it can't do. Each job gets a timeout through its context. If jobs must survive a restart, the queue belongs outside the process, for example in Redis or a broker.

### 22. How does Go's garbage collector work, and how do you make its life easier?
It is a concurrent mark-and-sweep collector: most of the work happens beside the program, and pauses are normally far below a millisecond. `GOGC` sets how much the heap may grow before the next run, `GOMEMLIMIT` a soft limit, which helps in containers. The lever is fewer allocations: preallocate slices and maps, use a builder, avoid conversions in hot loops. I measure first, with `-benchmem` and pprof.

### 23. How do you test in Go?
With the standard library: table-driven tests with a subtest per case, `httptest` for handlers, small fakes behind interfaces, and `testing/synctest` for timeouts without waiting. In CI `go vet` and `go test -race`. For databases I'd use a real one in a container. Benchmarks and fuzz tests are in the same tool.

### 24. Do you use generics?
For containers and helpers that are the same for every type: a set, `Map`, a cache keyed by any comparable type. Constraints say what the type must be able to do, and the tilde includes named types built on it. When the behaviour depends on the type, an interface with methods is the better tool, and a plain loop often beats a clever helper.

### 25. Scenario: your manager asks whether the Node API should be rewritten in Go because it is slow. What do you say?
First I'd find out where the time goes, with traces and a profile. If requests wait for the database, an index or a cache helps and a rewrite doesn't. If one part is heavy computing and blocks the event loop, I'd move just that into a worker thread or a small Go service, behind the same API, and compare. A full rewrite costs months without new features, and the team has to learn, review and run a second language.
