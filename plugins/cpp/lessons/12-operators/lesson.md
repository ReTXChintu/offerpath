---
id: operators
title: Operator overloading
order: 12
minutes: 12
interviewWeight: 2
topics: [c++, operator overloading, comparison operators, spaceship operator, stream operators]
---

## concept
In C++ you can define what `+`, `==`, `<` and `<<` mean for your own types. JavaScript has nothing like it: there, `a + b` on two objects gives a string of nonsense. In C++, `std::string` concatenation, `vector[i]`, `cout << x` and iterator `++` are all overloaded operators.

The rule that keeps it sane: an overloaded operator must **do what a reader expects from the built-in one**. `a + b` returns a new value and changes neither operand; `a += b` changes `a` and returns it; `==` and `!=` agree with each other; `<` is a strict ordering.

## step money
title: A value type with operators
kind: code
lang: cpp
check: lib
minutes: 12

### concept
The conventions, with a `Money` type that counts whole cents:

```cpp
struct Money {
  long cents = 0;

  Money& operator+=(const Money& other) {     // member: changes *this, returns it by reference
    cents += other.cents;
    return *this;
  }

  auto operator<=>(const Money&) const = default;   // C++20: generates == != < <= > >=
};

Money operator+(Money a, const Money& b) {    // non-member: a is a copy, so the caller's is untouched
  a += b;
  return a;
}

std::ostream& operator<<(std::ostream& out, const Money& m) {   // returns the stream, so << chains
  return out << '$' << m.cents / 100 << '.' << ...;
}
```

- **Write `+=` first, and `+` in terms of it.** `+` takes its left operand **by value** (a copy to work on) and returns it.
- **Binary operators are non-members** when both operands should be treated alike. `operator<<` must be a non-member: its left operand is the stream.
- **Comparisons**: before C++20 you wrote `==` and `<` and derived the rest by hand. Since C++20, **`operator<=>` (the "spaceship") with `= default`** compares the members in order and gives you all six operators, consistent by construction.
- An operator that can't fail should not surprise: no hidden allocation in `==`, no mutation in `<`.

Operators you should not overload: `&&`, `||` and `,` (they lose their evaluation order), and unary `&`.

### interview
I overload operators only where the meaning is the conventional one. I implement plus-equals as a member that returns star-this by reference, and plus as a non-member that copies the left operand and applies plus-equals. Stream output is a non-member returning the stream so it chains. For comparisons in C++20 I default the spaceship operator, which generates all six relational operators consistently.

### task
`Money` holds whole cents. Its operators are broken or missing:

- `a + b` must not change `a`, and must work on temporaries: `Money{100} + Money{50}`.
- `a += b` adds to `a` and returns a reference to `a`.
- All six comparisons (`==`, `!=`, `<`, `<=`, `>`, `>=`) must exist and agree. Use the C++20 defaulted `operator<=>`.
- `out << m` writes dollars and two digits of cents, `$12.05`, and returns the stream.

Amounts are never negative in the checks.

### hints
1. The starter's plus adds into its left operand. Write plus-equals as a member that changes the object, and plus as a function that takes its left operand by value, applies plus-equals to that copy and returns it.
2. One defaulted three-way comparison in the struct replaces the hand-written equal and less-than, and gives the other four as well.
3. The cents part must always be two digits: a value of 5 prints as 05. Print a zero in front when the remainder is below ten.
