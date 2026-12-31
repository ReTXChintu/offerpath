---
id: memory
title: Memory, and Go next to Node
order: 15
minutes: 24
interviewWeight: 3
topics: [go, golang, garbage collector, escape analysis, benchmarks, performance]
---

## step escape
title: Stack or heap?
kind: predict
minutes: 7
answer: 1

### concept
You never free memory in Go, and you never say where a value lives. The compiler decides:

- on the goroutine's **stack**: free of charge, gone when the function returns;
- on the **heap**: allocated, and later found by the **garbage collector**.

The rule is called **escape analysis**: a value goes to the heap when the compiler can't prove that nobody uses it after the function returned. Returning a pointer to a local variable is therefore perfectly safe in Go. It moves to the heap.

Typical reasons to escape: a pointer is returned or stored in something that lives longer, a value is put into an interface (`fmt.Println(x)`), a closure outlives the function, the size isn't known when compiling. `go build -gcflags=-m` prints the decisions.

**The garbage collector** runs mostly at the same time as your program, with pauses far below a millisecond. It doesn't move objects and has no generations, unlike V8. By default (`GOGC=100`) it starts when the heap has doubled since the last run. In a container, set `GOMEMLIMIT` a little below the memory limit, so that Go collects harder before the kernel kills it.

So the way to a faster program is usually **fewer allocations**, and you measure them:

```
$ go test -bench=. -benchmem
BenchmarkPlus-8       300   3900000 ns/op   53000000 B/op   9999 allocs/op
BenchmarkBuilder-8  20000     58000 ns/op      35000 B/op     16 allocs/op
```

That is time, bytes and allocations **per operation**. (`-8` is the number of cores used.)

### interview
The compiler's escape analysis puts values on the stack when it can prove they don't outlive the function, otherwise on the heap. The GC is concurrent, with sub-millisecond pauses, so the cost I look at is allocation. I measure with benchmarks and pprof first, then reduce: preallocate slices, reuse buffers, avoid needless pointers and interface conversions in hot loops.

### task
```go
type Point struct{ X, Y int }

func a() int {
	p := Point{1, 2}
	q := &p
	return q.X + q.Y
}

func b() *Point {
	p := Point{1, 2}
	return &p
}
```

Where does `p` live?

### choices
1. On the heap in both: its address is taken.
2. On the stack in `a`, on the heap in `b`.
3. On the stack in both, so `b` returns a pointer to freed memory.
4. On the stack in `a`; `b` doesn't compile.

### why
In `a` the pointer never leaves the function, so `p` can stay on the stack: taking an address isn't enough to escape. In `b` the pointer is returned, so the compiler moves `p` to the heap (`moved to heap: p`), and the pointer stays valid. In C, choice 3 would be true.

## step fewer-allocations
title: Ten thousand allocations less
kind: code
lang: go
check: lib
minutes: 10

### concept
Where allocations hide in ordinary code:

- **`s += part`** in a loop copies the whole text every time.
- **`append` without a size** grows the array again and again. If you know the length: `make([]T, 0, n)`.
- **`fmt.Sprintf`** is convenient; it puts every argument into an interface and returns a new string. In a hot loop, `strconv` does it for less.
- **`[]byte(s)` and `string(b)`** copy.

The pieces for building text cheaply:

```go
buf := make([]byte, 0, 1024)               // one allocation, if 1024 is enough
buf = append(buf, "total: "...)            // appends the bytes of a string
buf = strconv.AppendInt(buf, 1250, 10)     // writes the number, without a string between
buf = append(buf, '\n')
return string(buf)
```

`strings.Builder` has `Grow(n)` for the same purpose, and gives the string without a copy.

Do this **where a measurement says so**. Most code isn't hot, and there the clearer version wins. `sync.Pool` can reuse buffers between requests, but try the simple things first.

### interview
I start with a benchmark with -benchmem or a pprof heap profile. The usual wins are preallocating with the known capacity, a builder instead of plus, and strconv instead of fmt in hot paths. I don't do it everywhere, because it costs readability, and I keep the benchmark to prove that it helped.

### task
`CSV` turns rows into text, one line per row: `name,amount`. For 1000 rows it makes thousands of allocations.

Keep the result exactly the same, and bring it **below 50 allocations** for 1000 rows. The result panel shows what the compiler puts on the heap.

### hints
1. The growing text is copied for every row. Collect the bytes in one place that has room.
2. A builder alone isn't enough: the formatting allocates for each number. Package strconv can append a number to bytes without making a string first.
3. Estimate the size at the start, for example a fixed number of bytes per row. A guess that is too small only costs a few more allocations.

## step go-or-node
title: Go or Node for the next API?
kind: explain
minutes: 7
prompt: "Your team knows Node well. A new backend service is planned. When would you write it in Go, and when would you stay with Node?"
keyPoints: [Node handles many waiting connections well on one thread because its I/O does not block, CPU-heavy work blocks Node's event loop and needs worker threads or more processes, Go runs goroutines on all cores so mixed CPU and I/O work fits it, Go ships as one small static binary with low memory and a fast start, Node shares TypeScript and types with the frontend and has the npm ecosystem, the team's experience and hiring are a real cost of a second language, most APIs wait for the database so the language is rarely the bottleneck, measure before rewriting and move only the service that needs it]

### concept
| | Node | Go |
|---|---|---|
| Waiting for a database or an API | very good | very good |
| Computing: images, parsing, hashing | blocks everybody, unless in a worker | uses all cores |
| Memory of a small service | often 50 to 150 MB | often 10 to 30 MB |
| What you ship | runtime, code and `node_modules` | one file |
| Start | slower, grows with the packages | very fast |
| Types | checked while compiling, erased at run time | checked, and real at run time |
| Errors | easy to forget a `catch` | visible at every call, more typing |
| Packages | a package for everything | a strong standard library, fewer packages |
| Shared code with a React frontend | types, validation | none (an OpenAPI schema helps) |

The memory numbers are rough: they depend on the service. Say "typically", and measure your own.

**Reasons for Go**: a gateway or proxy with very many connections, CPU work beside the I/O, tools and agents that others install, a service where memory and start time cost money.

**Reasons to stay with Node**: an API that mostly calls a database, a team that writes TypeScript all day, types shared with the frontend, a deadline.

A strong answer doesn't call one of them faster. It asks **where the time goes**. If 95% of a request is waiting for PostgreSQL, a new language saves almost nothing, and an index saves a lot.

### interview
For a typical CRUD API I'd stay with Node: the time goes into the database, the team knows it, and we share types with the frontend. I'd pick Go when the service has CPU work next to its I/O, very many connections, or tight limits on memory and start time. And I'd move one service with a measured problem, not rewrite everything, because a second language also costs hiring, tooling and reviews.
