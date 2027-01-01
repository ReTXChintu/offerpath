---
id: memory
title: Memory and garbage collection
order: 8
minutes: 11
interviewWeight: 3
topics: [java, jvm, heap, stack, garbage collection, g1, memory leak, threadlocal, pass by value, outofmemoryerror, jit]
---

## step pass-by-value
title: "Predict: what a method can change"
kind: predict
minutes: 4
answer: 1

### concept
**Stack and heap.** Each thread has a **stack**: every method call puts a frame on it with the parameters and local variables, and the frame is gone at the return. Objects live on the **heap**, which all threads share. A local variable of type `Job` holds only a **reference** to the object on the heap. Endless recursion fills the stack (`StackOverflowError`); too many objects fill the heap (`OutOfMemoryError`).

**Java always passes by value.** For an object the value that is copied is the reference, exactly as in JavaScript: a method can change the object you gave it, but can't make your variable point to another one.

**Garbage collection.** The JVM starts from the roots (stacks, static fields, running threads), marks everything it can reach, and frees the rest. Reachable is what counts, so two objects that only point to each other are collected too. Most objects die young, so the heap has **generations**: a small young one that is cleaned often and fast, and an old one for what survives. The default collector **G1** splits the heap into regions and aims at short pauses; **ZGC** keeps pauses under a millisecond on very big heaps. `-Xmx` sets the largest heap size.

### interview
Local variables and references are on the thread's stack, objects are on the shared heap. Java passes everything by value; for objects that value is the reference, so a method can change the object's state but not the caller's variable. The garbage collector frees what can't be reached from the roots, and works by generations, because most objects die young. G1 is the default, ZGC is for very short pauses.

### task
What does this print?

```java
static void promote(Job j) {
    j.setTitle("Lead");
    j = new Job("CTO");
}

Job job = new Job("Developer");
promote(job);
System.out.println(job.getTitle());
```

### choices
1. `Developer`
2. `Lead`
3. `CTO`

### why
`promote` gets a copy of the reference. `setTitle` works on the one shared object, so the caller sees "Lead". The assignment only changes the method's own variable, and the CTO object becomes garbage at the return.

## step thread-local-leak
title: "A leak in a managed language: ThreadLocal"
kind: code
lang: java
check: lib
minutes: 7

### concept
A garbage collector doesn't prevent leaks. It keeps everything that can still be **reached**, also when nobody needs it any more. The usual suspects:

- a `static` map used as a cache without a limit;
- listeners that are registered and never removed;
- a key whose `hashCode` changed, so it can't be removed from its set;
- an inner class or lambda that holds the big object around it;
- a **`ThreadLocal`** that is never cleared.

A `ThreadLocal` gives each thread its own value. Frameworks use it to carry the current user or transaction without passing it through every method; Node's `AsyncLocalStorage` does the same job. But a server **reuses** its threads: the value stays on the thread after the request. That holds memory, and it is a **security bug**: the next request on that thread sees the last user.

How to find a leak: the memory after each full collection keeps rising. Take a **heap dump** (`jcmd <pid> GC.heap_dump file`, or `-XX:+HeapDumpOnOutOfMemoryError`), open it in Eclipse MAT, and follow the path from the biggest objects to their root.

### interview
A Java leak is an object that is still reachable but no longer needed: unbounded static caches, forgotten listeners, ThreadLocals on pooled threads. I'd see the heap after each full GC climb, take a heap dump, and look in Eclipse MAT for what dominates the heap and which reference holds it. A ThreadLocal I always clear in a finally block, because a pooled thread would hand the old value to the next request.

### task
`RequestHandler.handle(user, action)` runs an action for a user, on a thread from a pool. `CurrentUser.get()` tells the action who that is.

Repair the handler, so that after each request nothing is left on the thread: also when the action **throws**, and also when the request has no user (`null`). During the action `CurrentUser.get()` gives this request's user, or `null` when there is none.

### hints
1. Two things go wrong: nobody clears the value, and a request without a user doesn't set one.
2. Clearing must happen however the action ends. Which part of a try statement always runs?
3. A ThreadLocal has a method that takes the thread's value away entirely.
