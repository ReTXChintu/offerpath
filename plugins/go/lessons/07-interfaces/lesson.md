---
id: interfaces
title: Interfaces
order: 7
minutes: 21
interviewWeight: 3
topics: [go, golang, interfaces]
---

## step implicit
title: Who implements what?
kind: predict
minutes: 5
answer: 2

### concept
A Go interface is a list of methods. A type implements it **by having the methods**. There is no `implements` keyword, and the type doesn't have to know the interface. It is structural typing, as in TypeScript.

```go
type Stringer interface {
	String() string
}
```

An interface value holds two things: a **type** and a **value** of it. `any` is the empty interface: everything fits, as with `unknown`.

To get back to the concrete type:

```go
s, ok := v.(string)          // type assertion: ok is false instead of a panic

switch x := v.(type) {       // type switch
case string:  return len(x)
case []int:   return len(x)
case nil:     return 0
default:      return -1
}
```

A detail that surprises people: **pointer receivers count for the pointer only**. When `Save` is declared on `*Store`, then `*Store` implements `Saver`, but `Store` doesn't. The compiler says so: *method Save has pointer receiver*.

The famous ones are tiny: `io.Reader` (`Read`), `io.Writer` (`Write`), `error` (`Error`), `fmt.Stringer`. Because they are small, files, network connections, buffers and gzip streams all fit together.

### interview
Interfaces in Go are satisfied implicitly: a type fits if it has the methods, so I can define an interface for a type I don't own. The method set matters: with pointer receivers only the pointer type implements the interface. Good interfaces are small, one or two methods, like io.Reader.

### task
```go
type Saver interface{ Save() error }

type Store struct{}
func (s *Store) Save() error { return nil }

func keep(s Saver) {}

func main() {
	keep(&Store{}) // A
	keep(Store{})  // B
}
```

Which calls compile?

### choices
1. Both.
2. Neither: `Store` never says that it implements `Saver`.
3. Only A.
4. Only B.

### why
`Save` has a pointer receiver, so only `*Store` has the method when it is put into an interface. `Store{}` inside an interface would be a copy that nobody can take the address of. Nothing needs to be declared, so choice 2 is out.

## step small-interface
title: Ask only for what you use
kind: code
lang: go
check: lib
minutes: 8

### concept
In TypeScript you may write the interface next to the class that implements it. In Go it is the other way round: **the code that uses something declares the interface**, with just the methods it calls.

> Accept interfaces, return structs.

```go
// in package report, which only needs to read rates
type RateSource interface {
	Rate(currency string) (float64, error)
}
```

The payment client with its 20 methods fits without knowing it. And a test passes a three-line fake: no mocking library, no container for dependency injection. You hand the dependency in as a parameter or a field, and `main` puts the pieces together.

**Don't write an interface before you need one.** One implementation and no test that needs a fake: use the struct.

### interview
I define interfaces where they are consumed, as small as possible, and functions return concrete types. That gives loose coupling without a framework: main wires real implementations, and tests pass a small fake. I don't create an interface for every struct up front, only when there is a second implementation or a test needs one.

### task
`Remind` is tied to a real mail client, `*SMTPClient`, so it can't be tested.

1. Declare an interface **`Mailer`** with only the method that `Remind` needs.
2. Make `Remind` take a `Mailer` instead of `*SMTPClient`.
3. `Remind` sends to every address, and doesn't stop at a failure. It returns how many mails were sent, and the **first error** (or `nil`).

`*SMTPClient` must still fit, without a change.

### hints
1. The interface has one method. Copy its parameters and results from the client's method.
2. Interface types are used as they are: no star in front of the parameter's type.
3. Keep the first error in a variable, and only set it while it is still nil.

## step typed-nil
title: The nil that isn't nil
kind: code
lang: go
check: lib
minutes: 8

### concept
An interface value is a pair: *(type, value)*. It is `nil` only when **both** parts are empty.

```go
var p *MyError = nil
var err error = p      // the pair is (*MyError, nil)
err == nil             // false!
```

A nil pointer inside an interface makes an interface that isn't nil. The usual way to meet this:

```go
func check() *MyError { … }        // returns a concrete pointer type

func Run() error {
	return check()                  // wraps a nil pointer into an error
}
```

`Run` never returns `nil`. The caller sees `err != nil`, prints it, and gets `<nil>` or a crash.

The rules that prevent it:

- functions return the type **`error`**, never `*MyError`;
- on success, write the word **`nil`**;
- don't declare `var err *MyError` and return it at the end.

TypeScript has nothing like this, which is why interviewers like to ask.

### interview
An interface holds a type and a value, and it equals nil only when both are missing. If a function returns a nil pointer of a concrete error type as an error, the interface has a type, so err != nil is true although nothing went wrong. So I always declare error as the return type, and return a literal nil.

### task
`Validate` reports an error for every form, also for a good one.

Repair it: a valid form gives `nil`, an invalid one gives a `*FieldError` with the **first** wrong field: `name` (empty) before `age` (below 18). The messages stay: `name: is required`, `age: must be 18 or more`.

### hints
1. Look at the variable that is returned at the end. What type does it have, and what is inside the interface when nothing was wrong?
2. Return in the place where you find the problem, instead of carrying a variable to the end.
3. The last line of the function returns the plain word for "no error".
