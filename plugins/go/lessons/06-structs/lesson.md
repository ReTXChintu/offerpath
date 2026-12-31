---
id: structs
title: Structs, methods and pointers
order: 6
minutes: 15
interviewWeight: 3
topics: [go, golang, structs, pointers, methods]
---

## step receivers
title: Copies everywhere
kind: predict
minutes: 6
answer: 0

### concept
Go has no classes. It has **structs** (data) and **methods** (functions with a receiver):

```go
type Account struct {
	Owner   string
	balance int
}

func (a Account) Label() string { return a.Owner }         // value receiver
func (a *Account) Deposit(n int) { a.balance += n }        // pointer receiver
```

In JavaScript, objects are passed by reference. In Go **everything is copied**: assigning a struct, passing it to a function, returning it, ranging over a slice of structs. To share one, you use a **pointer**: `&acc` makes one, `*p` follows it, and `p.Owner` works without writing the star.

So with a **value receiver** the method gets a copy, and changes to it are lost. With a **pointer receiver** it works on the original.

Go helps with calls: `acc.Deposit(5)` on a variable takes the address for you.

When to use a pointer receiver:

- the method changes the struct;
- the struct is large, or holds something that must not be copied, such as a `sync.Mutex`;
- another method of the type has one already: don't mix.

There are no constructors. By convention a function `NewAccount(…)` returns a `*Account`, and where possible the zero value is ready to use.

### interview
Go passes everything by value, so a method with a value receiver works on a copy. I use pointer receivers when the method mutates, when the struct is big or contains a mutex, and then for all methods of that type, for consistency. Pointers in Go are safe: there is no pointer arithmetic, and the garbage collector keeps what they point to alive.

### task
What does this print?

```go
type Counter struct{ n int }

func (c Counter) AddA()  { c.n++ }
func (c *Counter) AddB() { c.n++ }

func main() {
	c := Counter{}
	c.AddA()
	c.AddB()

	list := []Counter{{n: 1}, {n: 2}}
	for _, x := range list {
		x.AddB()
	}
	fmt.Println(c.n, list[0].n, list[1].n)
}
```

### choices
1. `1 1 2`
2. `2 2 3`
3. `1 2 3`
4. `2 1 2`

### why
`AddA` increments a copy, so only `AddB` counts: 1. In the loop, `x` is a **copy** of each element. `AddB` changes that copy, and the list stays as it was. To change the elements, go by index: `list[i].AddB()`.

## step cart
title: A cart that remembers
kind: code
lang: go
check: lib
minutes: 9

### concept
**Changing elements of a slice** goes through the index, not the loop variable:

```go
for i := range items {
	items[i].Price *= 2
}
```

**Embedding** is Go's way to reuse: a field without a name lends its fields and methods to the outer struct.

```go
type Timestamps struct{ Created, Updated time.Time }

type Order struct {
	Timestamps        // order.Created works directly
	ID string
}
```

It is composition, not inheritance: an `Order` is not a `Timestamps`, and there is no `super` and no overriding from the inside.

**Hiding the inside**: when a method returns an internal slice, the caller shares its memory and can change your struct from outside. Return a copy when that matters.

### interview
I prefer composition: embedding promotes the fields and methods of an inner struct, but there is no subtype relation and no virtual dispatch. For encapsulation I keep fields unexported and return copies of internal slices and maps, because returning the slice itself hands out write access.

### task
The cart forgets what is added. Fix it so that:

- `Add` adds an item. When the cart already has one with this name, its `Qty` goes up instead;
- `Total` is the sum of price times quantity;
- `Items` returns the items in the order they were first added, and a caller who changes the result **doesn't change the cart**;
- `var c Cart` works without a constructor.

### hints
1. Look at the receivers: which of these methods must change the original?
2. In the loop that looks for an existing item, the loop variable is a copy. Change the element through its index.
3. Package slices has a function that copies a slice. Appending to a nil slice is fine, so the zero cart needs nothing special.
