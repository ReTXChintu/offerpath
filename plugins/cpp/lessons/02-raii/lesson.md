---
id: raii
title: "RAII: resources tied to scope"
order: 2
minutes: 18
interviewWeight: 3
topics: [c++, raii, destructors, resource management, scope]
---

## concept
In C++ an object's **destructor** runs at a moment you can see in the code: when its variable goes out of scope. Not "some time later, when the garbage collector gets to it", but at the closing brace, on **every** way out of the block: the normal end, an early `return`, or an exception flying through.

**RAII** ("resource acquisition is initialisation", a famously bad name) uses that guarantee: wrap every resource in an object whose **constructor acquires** it and whose **destructor releases** it. Then the resource can't leak, because the language runs the destructor for you.

The resource can be memory, a file, a socket, a database connection, a mutex lock, or just "a change that must be undone". JavaScript's `try { ... } finally { ... }` and Python's `with` solve the same problem at each call site; RAII solves it once, in the type.

## step predict-order
title: "Predict: when destructors run"
kind: predict
answer: 2
minutes: 3

### concept
```cpp
#include <iostream>
#include <string>

struct Noisy {
  std::string name;
  explicit Noisy(std::string n) : name(std::move(n)) { std::cout << name << " "; }
  ~Noisy() { std::cout << "~" << name << " "; }
};

int main() {
  Noisy a("a");
  {
    Noisy b("b");
  }
  Noisy c("c");
}
```

### task
What does the program print?

### choices
1. a b c ~a ~b ~c
2. a b c ~c ~b ~a
3. a b ~b c ~c ~a
4. a b ~b c ~a ~c

### why
`b` lives in the inner block, so its destructor runs at that block's closing brace, before `c` is even created: `a b ~b c`. At the end of `main`, the remaining locals are destroyed in the **reverse order of their construction**: `c` first, then `a`. Reverse order is what makes RAII safe: a later object may depend on an earlier one, so it must go first.

## step connection
title: A connection that closes itself
kind: code
lang: cpp
check: lib
minutes: 8

### concept
Manual cleanup has to be repeated on every path out of a function, and the paths are easy to miss:

```cpp
int count_rows(const std::string& table) {
  int handle = db::open("main");
  if (table.empty()) return -1;                    // forgot db::close
  int rows = db::query(handle, table.c_str());     // may throw: db::close is skipped
  db::close(handle);
  return rows;
}
```

The RAII version puts the cleanup in one place, the destructor:

```cpp
class Connection {
 public:
  explicit Connection(const char* name) : handle_(db::open(name)) {}
  ~Connection() { db::close(handle_); }

  Connection(const Connection&) = delete;             // one owner: copying would close twice
  Connection& operator=(const Connection&) = delete;

  int handle() const { return handle_; }
 private:
  int handle_;
};
```

Two details:

- **Delete the copy operations** of a class that owns a resource it can't duplicate. The compiler-generated copy would copy the handle, and both objects would close it.
- A constructor with one argument is marked **`explicit`**, so that a `const char*` is never silently converted into a `Connection`.

The standard library is full of RAII types: `std::string` and `std::vector` (memory), `std::unique_ptr` (any heap object), `std::fstream` (a file), `std::lock_guard` (a mutex).

### interview
RAII ties a resource to an object's lifetime: the constructor acquires, the destructor releases, and since destructors run on every exit from a scope, including exceptions, the resource can't leak. I make such a class non-copyable, or give it proper copy or move semantics, because a default copy would release the resource twice. Standard examples are unique_ptr, lock_guard and fstream.

### task
The database API of this step (in `resource.h`, already included):

```cpp
namespace db {
int open(const char* name);                 // returns a handle
void close(int handle);
int query(int handle, const char* table);   // the number of rows; throws std::runtime_error for an unknown table
}
```

1. Write the class `Connection`: its constructor opens the database with the given name, its destructor closes it, `handle()` returns the handle, and it can't be copied.
2. Rewrite `count_rows` to use a `Connection`, so the connection is closed on every path. It still returns `-1` for an empty table name and lets the exception of an unknown table escape.

### hints
1. Give Connection one private int for the handle. The constructor's initialiser list calls db::open; the destructor calls db::close with that handle.
2. Declare the copy constructor and the copy assignment as deleted, so two objects can never hold the same handle.
3. In count_rows, create a Connection as a local variable and remove every explicit close. The early return and the exception now clean up by themselves.

## step rollback
title: "RAII for more than memory: undo on failure"
kind: code
lang: cpp
check: lib
minutes: 7

### concept
A destructor can release anything, including "a change that was not finished". The pattern is a **guard** object:

1. the constructor remembers the old state;
2. the work happens;
3. when everything succeeded, the code calls `commit()`;
4. the destructor **restores the old state unless `commit()` was called**.

```cpp
void purchase(Account& account, long price, bool shipping_ok) {
  Transaction tx(account);                  // remembers the balance
  account.balance -= price;
  if (account.balance < 0) throw std::runtime_error("insufficient funds");   // rolled back
  if (!shipping_ok) return;                                                  // rolled back
  tx.commit();                              // keep the change
}
```

Every failure path (the `throw`, the early `return`, and any exception from code you call) undoes the change without a single extra line. Database transactions, file writes that go to a temporary file first, and UI "busy" flags are all written this way.

A destructor **must not throw**. If it throws while another exception is already unwinding the stack, the program is terminated. Destructors are `noexcept` by default; keep them simple.

### interview
RAII isn't only for memory. A guard object can snapshot state in its constructor and restore it in its destructor unless commit was called, which gives rollback on every early return and exception for free. Destructors must not throw, because a second exception during stack unwinding terminates the program.

### task
`purchase` is written and uses a `Transaction` guard. Write the guard:

- the constructor takes the `Account` by reference and remembers its balance;
- `commit()` marks the transaction as done;
- the destructor puts the remembered balance back, unless `commit()` was called;
- it can't be copied.

The starter's `Transaction` does nothing, so a failed purchase still takes the money.

### hints
1. The guard needs three members: a reference to the account, the balance it had at the start, and a flag that says whether commit was called.
2. commit only sets the flag.
3. The destructor checks the flag: when it is not set, it writes the remembered balance back to the account.
