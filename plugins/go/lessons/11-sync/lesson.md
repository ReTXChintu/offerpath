---
id: sync
title: Mutexes, races and worker pools
order: 11
minutes: 34
interviewWeight: 3
topics: [go, golang, mutex, race condition, worker pool, concurrency]
---

## step page-views
title: Find the race, add the lock
kind: code
lang: go
check: lib
minutes: 8

### concept
`n++` looks like one step. It is three: read, add, write. Two goroutines can read the same 41 and both write 42. In Node this can't happen, because nothing runs between two lines without an `await`.

Two goroutines use the same memory, at least one writes, and nothing orders them: that is a **data race**. The result isn't just "sometimes a wrong number"; the language promises very little about such a program. A map with concurrent writes even ends it: `fatal error: concurrent map writes`.

A **`sync.Mutex`** lets one goroutine in at a time:

```go
type Store struct {
	mu   sync.Mutex        // guards data
	data map[string]int
}

func (s *Store) Set(k string, v int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data[k] = v
}
```

- `defer` the unlock right after the lock, so no early return forgets it.
- **Reads need the lock too**, when somebody else may write.
- Never copy a struct that has a mutex: the copy has its own lock. So: pointer receivers.
- Go's mutex isn't reentrant. Locking it again in the same goroutine is a deadlock.
- Don't hold a lock during slow work such as a network call.

`sync.RWMutex` lets many readers in together. For a single number there is `atomic.Int64`.

You find races with **`go test -race`** (this step's checks use it). It reports only what really happens during the run, so it needs tests that use the code from several goroutines.

### interview
A data race is unsynchronized access to the same memory from two goroutines, where one writes. I protect shared state with a mutex next to the data, lock in both readers and writers, and defer the unlock. In CI the tests run with -race. It has no false alarms, but it only sees code paths that ran.

### task
`Views` counts page views and is used by many requests at once. The checks run it with the race detector.

Make it safe. `Snapshot` must return a map that the caller can keep and change, without touching the counter's own. `NewViews()` and the method names stay.

### hints
1. Put the lock into the struct, next to the map that it guards.
2. Every method that touches the map takes the lock, also the ones that only read.
3. Returning the inner map hands out memory that is changed later, outside the lock. Package maps can copy one, and the copying must happen while the lock is held.

## step check-then-act
title: No data race, still wrong
kind: predict
minutes: 5
answer: 2

### concept
A mutex protects **one locked section**, not your idea of what belongs together.

```go
if cache.Get(key) == nil {     // locks and unlocks inside
	cache.Set(key, load())     // locks and unlocks inside
}
```

Each call is safe. Between them, another goroutine can do the same thing. This is **check then act**, and it is a race condition although there is no data race: the memory is fine, the logic isn't.

You know it from databases: `SELECT` and then `UPDATE` in two requests loses updates in Node as well. An `await` between the check and the action has the same gap.

The answer is always the same: make the check and the action **one step**. One method that holds the lock for both, one SQL statement, `atomic.CompareAndSwap`, or one goroutine that owns the state and gets requests through a channel.

### interview
The race detector finds data races, meaning unsynchronized memory access. It can't find a race condition in the logic, such as check-then-act with two separately locked calls. I fix that by putting the check and the action into one critical section, so I design the API of a shared type around whole operations, like Withdraw, and not around Get and Set.

### task
`Balance()` and `Set()` each lock the account's mutex. The balance is 100. Two goroutines call `Withdraw(acc, 80)` at the same time.

```go
func Withdraw(acc *Account, amount int) bool {
	if acc.Balance() < amount {
		return false
	}
	acc.Set(acc.Balance() - amount)
	return true
}
```

What is true?

### choices
1. One of them always gets `false`, because the mutex lets only one in at a time.
2. `go test -race` will report the bug.
3. Both can return `true`, and the race detector stays silent.
4. It deadlocks: the mutex is locked twice.

### why
Both can read 100 before either writes, so both pass the check, and 160 goes out of an account with 100. Every single access holds the lock, so there is no *data* race to report. Nothing is locked twice at once, because each method unlocks before it returns. The repair is a method `Withdraw` on the account that holds the lock from the check to the write.

## step worker-pool
title: A worker pool
kind: code
lang: go
check: lib
minutes: 11

### concept
Goroutines are cheap; what they use isn't. Ten thousand at once open ten thousand database connections. So you limit how many work at the same time. It is the most frequent Go coding task in interviews.

**A pool of workers** reads from one channel of jobs:

```go
jobs := make(chan Job)
var wg sync.WaitGroup
for range workers {
	wg.Go(func() {
		for job := range jobs {   // ends when jobs is closed and empty
			run(job)
		}
	})
}
for _, j := range all {
	jobs <- j                     // waits while all workers are busy
}
close(jobs)                       // no more jobs: the workers go home
wg.Wait()
```

The order at the end matters: **close, then wait**. Without the close, the workers wait for more jobs for ever.

**A semaphore** does the same with one goroutine per item. A buffered channel with `n` places counts who is inside:

```go
sem := make(chan struct{}, n)
sem <- struct{}{}          // take a place, or wait for one
defer func() { <-sem }()   // give it back
```

A useful size: about the number of cores for computing, and what the other side can bear for network calls.

### interview
A worker pool is a fixed number of goroutines ranging over a jobs channel. The producer sends, then closes the channel, and a WaitGroup tells when all workers are done. The unbuffered channel gives back pressure: the producer can't run ahead. For I/O the size follows the limits of the database or API, for CPU work GOMAXPROCS.

### task
`Process(items, workers, work)` calls `work` for every item, one after another. Make at most `workers` of them run at the same time, and keep that number busy.

Return the results in the order of the items. No goroutine may be left at the end, also when there are fewer items than workers, or none.

### hints
1. What travels through the jobs channel? With the position of the item, a worker knows both what to do and where the result belongs.
2. The results slice has its full length from the start. Then two workers never write the same element.
3. Mind the end: first tell the workers that no more jobs will come, then wait for them.

## step load-once
title: Load each key once
kind: code
lang: go
check: lib
minutes: 10

### concept
**`sync.Once`** runs a function exactly once, whoever comes first. Everybody else **waits until it is done**:

```go
var once sync.Once
once.Do(loadConfig)
```

`sync.OnceValues(f)` turns a function with two results into one that computes them once and remembers them. That is a lazy singleton in one line:

```go
var config = sync.OnceValues(func() (*Config, error) { return readConfig("app.json") })
cfg, err := config()
```

For a **cache**, once per key is what you want. When a popular key is missing, a hundred requests ask at the same moment, and a hundred identical queries hit the database: a *cache stampede*. In Node you would put the *promise* into the map instead of the value. In Go you put an entry into the map that has its own `Once`:

1. lock the map, find or create the entry, unlock;
2. load through the entry's `Once`, **outside** the map's lock.

The second point is the one people miss. Holding the map's lock during a slow load makes every other key wait as well.

The well-known package `golang.org/x/sync/singleflight` does this without keeping the value.

### interview
sync.Once runs an initialisation once, and callers that arrive meanwhile wait for it. For a cache I keep an entry per key with its own Once, take the map lock only to find the entry, and load outside of it, so one slow key doesn't block the others. It protects the database from a stampede; singleflight is the ready-made version.

### task
`Cache.Get(key)` holds one lock while it loads. So all keys wait for one slow load. Change it so that:

- goroutines that ask for the same key at the same time cause **one** load, and all get its result;
- different keys load **at the same time**;
- a loaded value is kept, and so is an error (a real cache would rather forget errors).

### hints
1. The map's lock is needed only to look up or create the entry. The loading happens after it is released.
2. An entry is shared by everybody who asks for its key, so the map holds pointers, or functions.
3. Package sync has a helper that wraps a loading function so that it runs once and gives everybody both results. What it returns can be the map's value.
