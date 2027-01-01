---
id: start
title: "Go when you know Node: files, packages, names"
order: 1
minutes: 14
interviewWeight: 2
topics: [go, golang, go packages, go modules]
---

## step this-lab
title: What the compiler refuses
kind: predict
minutes: 6
answer: 2

### concept
Go is a small, compiled language. Coming from TypeScript, the big differences are these:

| TypeScript and Node | Go |
|---|---|
| types are erased; Node runs JavaScript | types are real; `go build` makes one native program with everything in it |
| `npm install`, `node_modules` | `go.mod`, and a large standard library: HTTP server, JSON, tests, crypto |
| ESLint, Prettier, Vitest: your choice | `go vet`, `gofmt`, `go test`: in the box, the same for everybody |
| one thread and an event loop | **goroutines** on all processor cores |
| `throw` and `try` | errors are ordinary return values |

A file starts with its **package**, then its imports. A program starts at `main` in package `main`:

```go
package main

import "fmt"

func main() {
	name := "Asha" // short for: var name string = "Asha"
	fmt.Println("Hello,", name)
}
```

The commands you will use at work: `go run .` (compile and run), `go build` (make the program), `go test ./...` (all tests), `go vet ./...` (find likely mistakes), `gofmt -w .` or `go fmt ./...` (format; nobody discusses style), `go mod tidy` (make `go.mod` match the imports).

**What is real in this lab.** The Go compiler, `go vet` and the race detector are the real ones, from Go 1.27, and your code runs as a normal program on this computer. You don't need Go installed. The lab calls the compiler itself, so you don't practise the `go` command here, and only the standard library is available. Checks about waiting use Go's own virtual clock (`testing/synctest`), so a "30 second" timeout takes no time. It is practice, not production experience: say so when an interviewer asks.

### interview
Go is a small statically typed language that compiles to a single native binary. What I notice coming from Node: concurrency is built in with goroutines, errors are return values, the tooling (format, test, vet) is standard, and I can ship one file in a tiny container without a runtime or node_modules.

### task
What happens when you run this program with `go run .`?

```go
package main

import (
	"fmt"
	"os"
)

func main() {
	total := 3
	fmt.Println("done")
}
```

### choices
1. It prints `done`.
2. It prints `done`, and warns about `total` and `os`.
3. It does not compile.
4. It compiles, and stops at run time.

### why
An unused import and an unused local variable are **compile errors** in Go, not lint warnings: `"os" imported and not used` and `declared and not used: total`. It is strict while you try things out, but no Go code base is full of dead imports. While experimenting, `_ = total` silences it. Editors add and remove imports for you when you save.

## step exported-names
title: Exported or not
kind: code
lang: go
check: lib
minutes: 8

### concept
A **package** is a folder. Every `.go` file in it belongs to it, and all of them see each other's names without an import. There is no per-file scope as with ES modules.

There is no `export` keyword either. **The first letter decides**:

- `Total`, `Item`, `Price`: a capital letter means other packages can use it;
- `total`, `item`, `price`: a small letter means only this package can.

It holds for functions, types, constants, variables, **struct fields and methods**. A type can be exported while some of its fields are not.

You import a package by its path: the module's name from `go.mod` plus the folder. Then you use the names with the package's name in front:

```go
import "shop/money"     // module shop, folder money

money.Format(1250)      // always with the prefix
```

So good names don't repeat the package: `money.Format`, not `money.FormatMoney`.

Packages can't import each other in a circle. The compiler refuses that, so you find a bad dependency on the day you write it.

A folder called `internal` is special: only code next to it can import what is inside. That is how a module keeps packages for itself.

### interview
A package is a folder, and visibility is by the first letter: a capital letter exports a name, a small one keeps it inside the package, also for struct fields and methods. I keep the exported surface small, use an internal folder for what other modules must not import, and import cycles are compile errors, which pushes you to clean layers.

### task
Two files of one module called `shop` are in the editor, each after its `==== file: …` line.

`main.go` can't use package `money` yet, because nothing in it is exported. Make this work:

- `money` offers **`Format`** to other packages: `Format(1250)` is `"₹12.50"`;
- `split` stays private to `money`: it is a detail;
- `Label` in `main.go` uses `Format`, so `Label("Tea", 1250)` is `"Tea: ₹12.50"`.

### hints
1. Look at the first letter of the function that the other package needs.
2. When you rename it, rename it where it is used too. The caller writes the package's name, a dot and the function's name.
3. The import path is the module's name, a slash and the folder. An import that isn't used is an error, so add it together with its first use.
