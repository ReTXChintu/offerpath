---
id: threads
title: "Threads: races, volatile and deadlocks"
order: 9
minutes: 17
interviewWeight: 3
topics: [java, multithreading, synchronized, volatile, race condition, deadlock, atomicinteger, reentrantlock, happens-before, java memory model]
---

## concept
Node runs your JavaScript on one thread, so two lines of yours never run at the same moment. A Java server handles each request on its own thread, and all of them share the objects on the heap. That is the biggest change of thinking when you come from Node: **any field that two requests can reach needs a plan**.

## step race
title: Check, then act
kind: code
lang: java
check: lib
minutes: 6

### concept
A **race condition**: the result depends on which thread is faster. The most common form is **check-then-act**:

```java
if (balance >= amount)        // thread A and thread B both see 100
    balance -= amount;        // both take 100: the balance is -100
```

Even `count++` is three steps (read, add, write), so two threads can lose an update.

`synchronized` lets one thread at a time into the code, per **lock object**:

```java
synchronized void withdraw(int amount) { … }     // the lock is `this`
synchronized (lock) { … }                         // the lock is a private object of yours
```

It does two things: mutual exclusion, and **visibility**: what a thread wrote before it left the lock is seen by the next one that enters the same lock. So **reads need the lock too**.

Alternatives: `AtomicInteger` for a single number (`incrementAndGet`, `updateAndGet`; it uses the processor's compare-and-swap instead of a lock), and `ReentrantLock` when you need `tryLock` or a timeout. Best of all is no shared mutable state: immutable objects and local variables need no lock.

### interview
A race condition happens when threads interleave between a check and the action on it, or inside a read-modify-write such as count++. I make the whole step atomic: synchronized or a lock around all the fields that belong together, or an AtomicInteger for one counter. The lock also gives visibility, so I guard reads with the same lock. First I ask whether the state must be shared at all.

### task
`Seats.book(name)` is called by many threads. Two people can get the last seat. Make the class correct:

- exactly as many bookings return `true` as there were seats;
- `free()` and `booked()` are right afterwards, and `free()` is never negative;
- `audit.write(...)` is called once for each seat that was given, not for the others.

### hints
1. Look at what happens when a second thread comes in while the first one is writing the audit line.
2. The check and the change have to be one step that no other thread can enter: the same lock around both.
3. The two methods that read the numbers need that lock as well.

## step volatile
title: "Predict: volatile"
kind: predict
minutes: 4
answer: 2

### concept
Each processor core has caches, and the compiler may keep a field in a register. So without a rule a thread can read an **old** value for ever: a loop `while (!stopped) { … }` may never end. The **Java Memory Model** says when a write must be visible to a read, by the **happens-before** relation. These create it:

- leaving a `synchronized` block, for the next thread that enters the same lock;
- writing a **`volatile`** field, for every later read of it;
- starting a thread (it sees all you did before) and `join()` (you see all it did).

`volatile` gives visibility and order. It gives **no** mutual exclusion.

### interview
volatile guarantees that a write is visible to other threads and isn't reordered, but not that a compound action is atomic. It fits a stop flag or a reference that is replaced as a whole. For count++ it isn't enough, since that is a read, an addition and a write; there I use an AtomicInteger, or a LongAdder under heavy load.

### task
`hits` is a field: `private volatile int hits = 0;`. Two threads each run `hits++` 100,000 times, and both have ended. What can `hits` be?

### choices
1. Always 200000, because volatile makes each write visible to the other thread
2. Always 100000, because each thread has its own copy
3. Often less than 200000, because hits++ is three steps
4. It throws a ConcurrentModificationException

### why
Both threads always see the newest value, but between a thread's read and its write the other one can write as well. Then one of the two additions is lost. An `AtomicInteger` with `incrementAndGet()` gives 200000 every time.

## step deadlock
title: Two locks and a deadlock
kind: code
lang: java
check: lib
minutes: 6

### concept
A **deadlock**: thread A holds lock 1 and waits for lock 2, thread B holds lock 2 and waits for lock 1. Both wait for ever, without an exception and without using the processor. It needs four things at once: locks only one can hold, holding one while waiting for another, no way to take a lock away, and a **circle** of waiting.

Break the circle: **always take the locks in the same order** everywhere, for example by id. Other ways: hold only one lock at a time, or `ReentrantLock.tryLock(1, SECONDS)` and give up.

To find one, take a **thread dump** (`jstack <pid>` or `jcmd <pid> Thread.print`). It says "Found one Java-level deadlock" and shows who waits for which lock. Databases have deadlocks too, for the same reason and with the same cure; they notice, and roll one transaction back.

### interview
A deadlock is a circle of threads that each hold a lock and wait for the next one. I prevent it with a fixed global order for taking locks, keep locked sections short, and never call foreign code while holding a lock. If a service hangs without CPU use, I take a thread dump with jstack: it names the deadlocked threads and the locks. With row locks in a database I sort the ids before I update them, for the same reason.

### task
`Transfers.transfer(from, to, amount)` locks both accounts, because nobody may see the money in neither of them. When Asha sends to Ravi while Ravi sends to Asha, both threads hang. Repair it:

1. Take the two locks in a fixed order. The rest of this application locks the account with the **lower id** first.
2. Keep both locks while the money moves, and lock the accounts themselves (`synchronized` on the account), since other code does so too.
3. When there isn't enough money, `withdraw` throws; then nothing may change.

### hints
1. The order of the locks doesn't have to be the order of the money. Which account is locked first should depend on the ids, not on who sends.
2. Work out two variables, first and second, before you lock anything.
3. Inside both locks the withdrawal comes first; if it throws, the deposit doesn't happen, and nothing needs repair.
