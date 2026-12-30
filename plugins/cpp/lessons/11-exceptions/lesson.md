---
id: exceptions
title: Exceptions and exception safety
order: 11
minutes: 22
interviewWeight: 3
topics: [c++, exceptions, exception safety, strong guarantee, noexcept, stack unwinding, copy and swap]
---

## concept
`throw`, `try` and `catch` look like JavaScript's. What is different is what happens **between** the throw and the catch. C++ walks back up the call stack and **destroys every local object on the way**, running its destructor. That is **stack unwinding**, and it is why RAII and exceptions belong together: cleanup needs no `finally`, because destructors are the `finally`.

```cpp
try {
  risky();
} catch (const std::out_of_range& e) {     // catch by const reference
  log(e.what());
} catch (const std::exception& e) {        // the base of the standard exceptions
  log(e.what());
  throw;                                   // rethrow the same exception
}
```

Rules worth knowing by heart: **throw by value, catch by const reference** (catching by value copies and slices a derived exception); `throw;` rethrows the current exception unchanged; an exception that nobody catches calls `std::terminate`; and a destructor must not throw.

## step predict-unwinding
title: "Predict: stack unwinding"
kind: predict
answer: 0
minutes: 3

### concept
```cpp
#include <iostream>
#include <stdexcept>

struct Guard {
  const char* name;
  ~Guard() { std::cout << name << " "; }
};

void inner() {
  Guard g{"inner"};
  throw std::runtime_error("failed");
}

void outer() {
  Guard g{"outer"};
  inner();
  std::cout << "after ";
}

int main() {
  try {
    outer();
  } catch (const std::exception&) {
    std::cout << "caught ";
  }
}
```

### task
What does it print?

### choices
1. inner outer caught
2. caught inner outer
3. inner outer after caught
4. caught

### why
The exception leaves `inner`, so `inner`'s local `Guard` is destroyed: `inner`. It then leaves `outer` at the call, skipping the rest of the function (`after` is never printed), and `outer`'s `Guard` is destroyed: `outer`. Only then does control arrive in the `catch` block: `caught`. Destructors run during unwinding, innermost first, before the handler.

## step strong-guarantee
title: "All or nothing: the strong guarantee"
kind: code
lang: cpp
check: lib
minutes: 10

### concept
"Exception safe" is not yes or no. A function gives one of three **guarantees** about the state it leaves when an exception passes through it:

| Guarantee | Promise |
|---|---|
| **Basic** | no leaks, and every object is still valid (but its value may have changed) |
| **Strong** | **all or nothing**: when it throws, the state is exactly as before the call |
| **Nothrow** | it never throws (`noexcept`): destructors, `swap`, move operations |

The classic failure is an operation in two steps:

```cpp
void transfer(Account& from, Account& to, long amount) {
  from.withdraw(amount);
  to.deposit(amount);        // throws: the money has left `from` and arrived nowhere
}
```

Two techniques give the strong guarantee:

**Undo on failure.** Catch, reverse the first step, and rethrow with `throw;` (or use a rollback guard, as in the RAII lesson):

```cpp
from.withdraw(amount);
try {
  to.deposit(amount);
} catch (...) {
  from.deposit(amount);      // must not fail itself
  throw;
}
```

**Copy and swap.** Do all the work that can throw on a **copy**, and when it has succeeded, `swap` the copy with the real object. `swap` doesn't throw, so the object is either fully updated or untouched:

```cpp
std::vector<int> updated = target;      // work on a copy
for (int x : items) updated.push_back(validated(x));   // may throw: target is untouched
target.swap(updated);                   // commit: can't throw
```

Mark functions that can't fail **`noexcept`**. It is a promise the compiler enforces by terminating the program if broken, and the library relies on it (`std::vector` only moves elements when their move constructor is `noexcept`).

### interview
There are three exception-safety guarantees: basic, meaning no leaks and valid objects; strong, meaning the operation either completes or leaves the state unchanged; and nothrow. I get the strong guarantee by doing the throwing work first on a copy and committing with a non-throwing swap, or by undoing completed steps in a catch block and rethrowing. RAII gives the basic guarantee almost for free.

### task
Both functions leave a half-finished change behind when they throw. Give them the **strong guarantee**:

- `transfer(from, to, amount)`: when the deposit throws, the withdrawal is undone, and the same exception reaches the caller.
- `add_all(target, items)`: appends every item to `target`; a negative item throws `std::invalid_argument`, and then `target` must be exactly as it was.

`Account` is given: `withdraw` throws when the balance is too low, `deposit` throws when the balance would pass the account's limit.

### hints
1. In transfer, wrap the deposit in a try block. In the catch block, put the amount back into the first account and rethrow the same exception with a bare throw.
2. In add_all, do not touch target until every item has been checked. Build the new content in a copy of target.
3. When the copy is complete, swap it with target. A swap of two vectors can't throw, so the change is all or nothing.

## step custom-exception
title: "Your own exception type"
kind: code
lang: cpp
check: lib
minutes: 9

### concept
An exception type carries **what went wrong** in its type and **details** in its members. Derive from the standard hierarchy so that generic code can still catch it as a `std::exception` and print `what()`:

```cpp
class ParseError : public std::runtime_error {
 public:
  ParseError(const std::string& message, int line)
      : std::runtime_error(message), line_(line) {}
  int line() const { return line_; }
 private:
  int line_;
};
```

The standard hierarchy in short: `std::exception` is the root. `std::logic_error` (`invalid_argument`, `out_of_range`) means a bug in the caller. `std::runtime_error` means something outside the program's control went wrong.

Catching well matters as much as throwing:

- **Catch what you can handle, and nothing else.** A `catch (...)` that returns a default hides out-of-memory errors and real bugs along with the error you expected.
- **Catch by `const` reference.** `catch (std::runtime_error e)` copies the exception and slices a `ParseError` down to its base.
- Order handlers from the **most derived** type to the base: the first matching handler wins.

When **not** to throw: for outcomes that are a normal part of the function's job. "The user typed letters" is expected input, and an `std::optional` or an error value reads better than a `try` around every call. Exceptions are for errors the immediate caller usually can't deal with.

### interview
I derive custom exceptions from the standard hierarchy, usually runtime_error, so they carry a message through what and extra data in members. I throw by value and catch by const reference, most derived type first, and I only catch what I can actually handle; a catch-all that swallows everything hides real failures. For expected outcomes like invalid user input I'd return an optional or an error value instead of throwing.

### task
A file of numbers, one per line, is summed. Fix the error handling:

- `ParseError` derives from `std::runtime_error`, so its message is available through `what()`, and it has `line()`.
- `parse_number(text, line)` throws a `ParseError` with that line number when `text` is not a whole number. (A number too large for an `int` still throws `std::out_of_range`, from `std::stoi`.)
- `sum_lines(lines)` sums the numbers; lines are numbered from 1.
- `try_sum(lines)` returns the sum, or `std::nullopt` when a line is not a number. It handles **only** `ParseError`: every other exception must reach the caller.

### hints
1. Give ParseError a base class: std::runtime_error. Its constructor passes the message to the base and keeps the line in a member.
2. In sum_lines, the first line is line 1, not line 0.
3. try_sum's handler catches everything, also the out_of_range that it has no answer for. Catch a ParseError by const reference, and nothing else.
