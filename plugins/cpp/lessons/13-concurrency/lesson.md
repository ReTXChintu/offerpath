---
id: concurrency
title: "Threads, mutexes and atomics (read and predict)"
order: 13
minutes: 18
interviewWeight: 2
topics: [c++, concurrency, threads, mutex, atomic, data race, deadlock, condition variable]
---

## concept
**This lesson has no code to run.** Your C++ runs here as single-threaded WebAssembly, and the sandbox's standard library is built without thread support, so `<thread>` and `<mutex>` can't be included in this lab. The ideas are still asked in most C++ interviews, so this lesson is for reading and predicting. To try the snippets, paste them into Compiler Explorer (godbolt.org) or any compiler with `-std=c++20 -pthread`, and add `-fsanitize=thread` to see data races reported.

If an interviewer asks whether you have written multi-threaded C++, say what is true: what you have studied, and what you have built.

## step threads-and-races
title: "Threads, data races and how to prevent them"
kind: read
minutes: 7

### concept
A **thread** runs a function at the same time as the rest of the program, in the same memory:

```cpp
#include <thread>

std::thread worker([] { do_work(); });   // starts running now
worker.join();                           // wait for it; a std::thread that is destroyed
                                         // without join() or detach() calls std::terminate
std::jthread safer([] { do_work(); });   // C++20: joins in its destructor (RAII)
```

A **data race** is two threads accessing the same memory at the same time, at least one of them writing, with nothing to order them. It is **undefined behaviour**, not just "a wrong number". `counter++` is three steps (read, add, write), and two threads can interleave them.

Three tools, from the most general to the most specific:

**A mutex** lets one thread at a time into a critical section. Lock it with an RAII guard, never by hand, so that it is released on every path:

```cpp
std::mutex m;
long balance = 0;

void deposit(long amount) {
  std::lock_guard<std::mutex> lock(m);   // locks here, unlocks at the closing brace
  balance += amount;
}
```

`std::scoped_lock` (C++17) locks **several** mutexes at once without deadlock. `std::unique_lock` can be unlocked early and is what a condition variable needs.

**An atomic** makes single operations on one variable indivisible, without a lock:

```cpp
std::atomic<int> counter{0};
counter++;                 // one atomic step
counter.fetch_add(5);
```

It protects **one operation on one variable**. Two atomic operations in a row are not atomic together.

**A condition variable** lets a thread sleep until another thread says something changed. Always wait with a **predicate**: a wakeup can be spurious, and the notify may come before the wait.

```cpp
std::unique_lock<std::mutex> lock(m);
cv.wait(lock, [&] { return !queue.empty(); });   // sleeps with the mutex released; rechecks on wakeup
```

A **deadlock** is two threads each holding a lock the other needs. Prevent it by always taking locks in the same order, or by taking them together with `std::scoped_lock`.

And the cheapest tool of all: **don't share**. Give each thread its own data and pass results back by value (`std::async` returns a `std::future`), or share only data that is immutable.

### interview
A data race is unsynchronised concurrent access to the same memory with at least one write, and it's undefined behaviour. I protect shared state with a mutex held through a lock_guard or scoped_lock so it's released on every path, use atomics for single counters and flags, and wait on a condition variable with a predicate because of spurious wakeups. I avoid deadlock by a fixed lock order or scoped_lock over all the mutexes, and I prefer designs that don't share mutable state at all.

## step predict-race
title: "Predict: two threads, one counter"
kind: predict
answer: 3
minutes: 3

### concept
```cpp
#include <iostream>
#include <thread>

int counter = 0;

void work() {
  for (int i = 0; i < 100000; i++) counter++;
}

int main() {
  std::thread a(work);
  std::thread b(work);
  a.join();
  b.join();
  std::cout << counter << "\n";
}
```

### task
What does the program print?

### choices
1. Always 200000.
2. Always 100000: the second thread overwrites the first.
3. It does not compile: a global can't be used from two threads.
4. It is a data race, so undefined behaviour: usually some number up to 200000 that changes from run to run.

### why
`counter++` reads the value, adds one and writes it back. Both threads do that at the same time on the same `int` with no synchronisation: a data race, which is undefined behaviour. In practice increments get lost when both threads read the same old value, so you see a different number below 200000 on most runs (and an optimising compiler may do something else entirely). Fixes: make it `std::atomic<int> counter`, or guard the increment with a `std::mutex`, or let each thread count in a local and add the two results at the end.

## step predict-atomic
title: "Predict: is an atomic enough?"
kind: predict
answer: 1
minutes: 4

### concept
A shop has 1 item left. Two threads run `buy()` at the same time:

```cpp
#include <atomic>

std::atomic<int> stock{1};
std::atomic<int> sold{0};

void buy() {
  if (stock > 0) {     // check
    stock--;           // then act
    sold++;
  }
}
```

Every single operation on `stock` and `sold` is atomic.

### task
Can `sold` end up as 2?

### choices
1. No: both variables are atomic, so the code is thread-safe.
2. Yes: both threads can pass the check before either one decrements.
3. No: the second thread waits until the first one has finished `buy()`.
4. The code is a data race, so anything can happen.

### why
There is no data race here: each read and each decrement is atomic. But the **check and the act are two separate operations**. Thread A reads `stock > 0` (true), thread B reads `stock > 0` (still true), then both decrement: `stock` is -1 and `sold` is 2. This is a *race condition* (a logic bug in the ordering), not a *data race*. Fixes: hold a mutex around the whole check-then-act, or do it as one atomic step with a compare-and-swap loop (`compare_exchange_weak`). Atomics make single operations safe, not sequences of them.

## step predict-deadlock
title: "Predict: two locks, two orders"
kind: predict
answer: 2
minutes: 4

### concept
```cpp
#include <mutex>

struct Account {
  std::mutex m;
  long balance = 0;
};

void transfer(Account& from, Account& to, long amount) {
  std::lock_guard<std::mutex> first(from.m);
  std::lock_guard<std::mutex> second(to.m);
  from.balance -= amount;
  to.balance += amount;
}
```

Thread 1 calls `transfer(alice, bob, 10)` while thread 2 calls `transfer(bob, alice, 5)`.

### task
What can happen?

### choices
1. Nothing wrong: both balances are protected by their mutex.
2. A data race on the balances.
3. A deadlock: each thread holds one mutex and waits for the other forever.
4. An exception: a mutex can't be locked by two threads.

### why
Thread 1 locks `alice.m`, thread 2 locks `bob.m`. Now thread 1 waits for `bob.m` and thread 2 waits for `alice.m`, and neither ever lets go: a deadlock. It needs unlucky timing, so it passes every test and hangs in production. The cure is to make every thread take the locks in the **same order**, or to take both at once: `std::scoped_lock lock(from.m, to.m);` uses a deadlock-avoidance algorithm, whatever order the arguments come in. (And a transfer from an account to itself would lock the same mutex twice, which is undefined behaviour for `std::mutex`: check for it.)
