---
id: goroutines
title: Goroutines and channels
order: 10
minutes: 37
interviewWeight: 3
topics: [go, golang, goroutines, channels, concurrency]
---

## step not-an-event-loop
title: Not an event loop
kind: predict
minutes: 7
answer: 1

### concept
Node runs your JavaScript on **one thread**. Waiting is cheap, but one long computation stops everything.

In Go you put `go` in front of a call, and it runs at the same time as the rest:

```go
go sendMail(user)      // a goroutine
saveLog(user)          // goes on at once
```

A **goroutine** is a very light thread. It starts with about 2 KB of stack, so 100,000 of them are normal. Go's scheduler spreads them over **all processor cores** and puts a waiting goroutine aside, so that a network call blocks the goroutine and not the thread.

| | Node | Go |
|---|---|---|
| waiting for I/O | callback, promise, `await` | plain blocking code in a goroutine |
| heavy computing | blocks everybody; needs a worker thread | runs on another core; the rest goes on |
| two pieces of your code at the same moment | never | **yes**, so shared data needs protection |
| `async` functions | infect their callers | every function is just a function |

The third row is the price. In JavaScript nothing can happen between two lines without an `await`. In Go, anything can.

And nothing waits for a goroutine by itself. There is no promise to await, and **when `main` returns, the program ends**, with every goroutine in it.

### interview
Node has one thread for JavaScript with non-blocking I/O. Go has goroutines: cheap threads that the runtime multiplexes over all cores, so I write straightforward blocking code and still serve many connections, and CPU-heavy work doesn't freeze the server. The cost is that goroutines really run in parallel, so shared memory needs a mutex or channels, and I have to make sure every goroutine ends.

### task
What does this program print?

```go
func main() {
	go fmt.Println("goroutine")
	fmt.Println("main")
}
```

### choices
1. Always `main`, then `goroutine`, like a callback in Node.
2. `main` for sure; `goroutine` perhaps, before or after it, or not at all.
3. Always `goroutine`, then `main`.
4. It does not compile: the result of `go` must be used.

### why
The new goroutine gets ready to run, but nobody waits for it. When `main` returns first, the program is over and the goroutine never prints. In Node the process stays alive while work is pending; in Go it doesn't. You wait with a `sync.WaitGroup` or a channel.

## step fetch-all
title: Promise.all in Go
kind: code
lang: go
check: lib
minutes: 9

### concept
To wait for several goroutines, use a **`sync.WaitGroup`**. Since Go 1.25 it has a method that starts and counts in one step:

```go
var wg sync.WaitGroup
for _, job := range jobs {
	wg.Go(func() {
		run(job)
	})
}
wg.Wait()   // blocks until all of them are done
```

In older code you see `wg.Add(1)` before `go func() { defer wg.Done(); … }()`. It is the same thing by hand.

**Where do the results go?** Not into a shared slice with `append`: two goroutines appending at the same time lose results. That is a **data race**. The easy way is a slice with a place for each result:

```go
results := make([]string, len(urls))
// goroutine i writes results[i], and nobody else touches it
```

Different elements are different memory, so this needs no lock. The order is right too, as with `Promise.all`.

These checks run with Go's **race detector** switched on (`go test -race`). It reports two goroutines that use the same memory without anything that orders them.

### interview
My Promise.all is a WaitGroup and a results slice with one slot per goroutine: each writes its own index, so there is no lock and the order is kept. Appending to a shared slice from several goroutines is a data race. In production code I often use errgroup, which adds the first error and cancels the rest.

### task
`FetchAll` gets the pages one after another. Fetch them **all at the same time**, and return the texts in the order of the urls.

When at least one fetch fails, return `nil` and one of the errors, after all of them have finished. An empty list gives an empty result.

### hints
1. Start one goroutine for each url, and wait for all of them before you return.
2. Give each goroutine a place of its own for its text, and another one for its error.
3. After the waiting, look through the errors. errors.Join is handy here: it ignores nil errors, and gives nil when there is none.

## step pipeline
title: "Channels: send, receive, close"
kind: code
lang: go
check: lib
minutes: 8

### concept
A **channel** is a typed pipe between goroutines:

```go
ch := make(chan int)      // unbuffered
ch <- 5                   // send
n := <-ch                 // receive
```

On an **unbuffered** channel, send and receive meet: the sender waits until somebody receives. So a channel passes a value *and* makes the two goroutines wait for each other. A **buffered** one, `make(chan int, 10)`, has 10 places; a send waits only when they are full.

**Closing** says "nothing more will come". It is not a cleanup, and most channels are never closed. You close when a receiver must know the end:

```go
close(ch)
for n := range ch { … }    // receives until the channel is closed and empty
n, ok := <-ch              // ok is false after the last value
```

Only the **sender** closes, once. Sending on a closed channel panics.

The usual shape of a producer: make the channel, start a goroutine that fills and closes it, return the channel at once. The type `<-chan int` lets the caller only receive:

```go
func numbers() <-chan int {
	out := make(chan int)
	go func() {
		defer close(out)
		…
	}()
	return out
}
```

"Don't communicate by sharing memory; share memory by communicating" is Go's proverb for this.

### interview
An unbuffered channel is a rendezvous: the send completes when someone receives. A buffered one decouples them up to its size, which also gives back pressure. The sending side closes, to tell a ranging receiver that there is no more. Compared with Node, a channel is closest to an async iterator or a stream with a highWaterMark.

### task
Build two stages of a pipeline. Both return their channel **at once** and do their work in a goroutine:

- `Lines(text)` sends each line of the text that isn't empty after `strings.TrimSpace`, trimmed;
- `Upper(in)` receives lines and sends them in upper case.

`for line := range Upper(Lines(text))` must end by itself.

### hints
1. The starter blocks for ever: nobody receives while the function itself is sending. Where should the sending happen?
2. A receiver that ranges over a channel stops only when the sender closes it. A deferred call at the top of the goroutine does it on every path.
3. The second stage ranges over its input. When that ends, it closes its own output.

## step channel-states
title: Closed and nil channels
kind: predict
minutes: 5
answer: 3

### concept
What happens depends on the state of the channel. This table is asked in many interviews:

| | nil channel | open | closed |
|---|---|---|---|
| **send** | blocks for ever | waits for a receiver or a free place | **panics** |
| **receive** | blocks for ever | waits for a value | gives what is left, then the **zero value at once**, `ok` false |
| **close** | panics | fine | **panics** |

Two uses follow from it:

- **Closing is a broadcast.** Every goroutine that receives from a closed channel goes on at once. One `close(done)` stops a hundred goroutines; a send would reach only one of them. This is how `ctx.Done()` works.
- In a `select`, a case with a **nil channel never fires**. Setting a channel variable to nil switches its case off.

When *all* goroutines of a program are blocked, the runtime ends it: `fatal error: all goroutines are asleep - deadlock!`. If only some are stuck, nothing is reported: they stay, with their memory, until the program ends. That is a **goroutine leak**.

### interview
Sending on a closed channel panics, receiving from it returns the zero value immediately with ok false, and a nil channel blocks for ever in both directions. Because a receive on a closed channel never blocks, closing works as a broadcast to stop many goroutines. The runtime only detects a deadlock when every goroutine is blocked.

### task
What does this print?

```go
ch := make(chan int, 3)
ch <- 1
ch <- 2
close(ch)

a := <-ch
b := <-ch
c, ok := <-ch
fmt.Println(a, b, c, ok)
```

### choices
1. It panics: the channel is closed before it is read.
2. It blocks at the third receive: there is no third value.
3. `0 0 0 false`
4. `1 2 0 false`

### why
Closing doesn't throw away what is in the buffer. The first two receives get 1 and 2. After that the channel is closed *and* empty, so a receive returns the zero value at once, with `ok` false. Without the `close`, choice 2 would be right.

## step fastest
title: The first answer wins, and nobody is left behind
kind: code
lang: go
check: lib
minutes: 8

### concept
**`select`** waits for several channel operations and takes the first that is ready. If several are, it picks one at random.

```go
select {
case res := <-results:
	return res, nil
case <-time.After(2 * time.Second):
	return "", ErrTimeout
}
```

This is `Promise.race`, with the timeout as just another channel. With a `default` case, `select` doesn't wait at all: "send if there is room, otherwise drop it".

Now the trap. You ask three servers and return after the first answer. The other two goroutines finish later and want to send:

```go
results := make(chan string)       // unbuffered
go func() { results <- ask(s) }()  // nobody receives any more: blocked for ever
```

Each call leaks two goroutines. After a day the service has millions and runs out of memory. In Node a losing promise is simply garbage collected; **a blocked goroutine never is**.

The fix is a **buffer with room for everyone**: `make(chan string, len(servers))`. The late ones put their answer into the buffer and end, and the garbage collector takes the channel. Where the work itself should stop too, you cancel it with a context, two lessons further on.

### interview
select waits on several channels, so a timeout is one more case. The classic leak is returning after the first result while other goroutines still try to send on an unbuffered channel: they block for ever and are never collected. I give the channel a buffer for every sender, or I cancel them through a context. In production I watch the goroutine count and look at the pprof goroutine profile.

### task
`Fastest(servers, ask, timeout)` asks all servers at the same time.

- It returns the first **good** answer; a server that fails doesn't count.
- When all of them fail, it returns `ErrAllFailed`, without waiting for the timeout.
- When there is no good answer in time, it returns `ErrTimeout`.
- **No goroutine may stay blocked** when the function returned early.

### hints
1. The starter's losers never end. How many results can arrive after nobody listens any more, and where could they go?
2. Send the errors through the channel too, together with the answers. Then you can count them.
3. Make the timer channel once, before the loop. Inside the loop, every round would start a new timeout.
