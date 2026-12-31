# Java and Spring interview questions

Short model answers. Say them in your own words, with an example from the lessons or the job tracker project. If you have used Java only in practice projects, say so: "in a practice project I built" is a good start, and invented experience is found out with the next question.

### 1. What is the difference between == and equals()?
On primitives `==` compares values. On objects it asks whether both variables point to the same object, while `equals` compares content, if the class overrides it. Strings and boxed numbers are objects, so I compare them with `equals`, or `Objects.equals` when one can be null. `==` on `Integer` seems to work up to 127 because small values come from a cache.

### 2. What is the contract between equals() and hashCode()?
Equal objects must have equal hash codes; different objects may share one. A `HashMap` finds the bucket by the hash code and the entry in it by `equals`, so if I override only `equals`, a lookup misses and a set keeps duplicates. Both must use the same fields, best ones that never change. Records write both for me.

### 3. How does a HashMap work inside?
It is an array of buckets. The key's hash code, mixed a little, picks the bucket, and `equals` finds the entry. Entries that share a bucket form a list, which turns into a balanced tree when it gets longer than 8. At 75 percent load the array doubles and the entries are spread again. Access is O(1) on average and O(log n) with many collisions. It keeps no order and isn't thread-safe.

### 4. Which collection do you choose when?
`ArrayList` for lists, `ArrayDeque` for stacks and queues, `HashMap` and `HashSet` for lookups. `LinkedHashMap` when the insertion order matters, `TreeMap` for sorted keys or ranges, `ConcurrentHashMap` when several threads share it. I avoid `LinkedList`: walking its nodes costs more than moving array elements.

### 5. Why are strings immutable, and when do you use a StringBuilder?
Immutable strings can be shared between threads, kept in the string pool, used as map keys with a cached hash code, and trusted after a security check. The cost is a new object for each change, so I build text in a loop with a `StringBuilder`; `+=` there copies everything again and again.

### 6. What do records, sealed types and pattern matching give you?
A record is an immutable data class in one line, with constructor, accessors, `equals`, `hashCode` and `toString`. A sealed interface lists its allowed implementations. Together with a `switch` over record patterns I get what a discriminated union is in TypeScript: without a `default` the compiler checks that every case is covered. Records are final since Java 16, sealed types since 17, patterns in `switch` since 21.

### 7. What is type erasure, and what does PECS mean?
Type arguments exist only for the compiler; at run time a `List<String>` is a `List`. So there is no `new T()` and no `instanceof List<String>`. Generics are invariant, and wildcards open them: producer `extends`, consumer `super`. If I only read from a parameter I take `? extends T`, if I only write to it `? super T`.

### 8. Checked or unchecked exceptions?
Checked ones must be caught or declared, for outside trouble a caller can handle. Unchecked ones extend `RuntimeException`. In services I translate low-level exceptions into unchecked domain exceptions, keep the original as the cause, and handle them in one place. I close resources with try-with-resources, which closes in reverse order and keeps a second failure as suppressed.

### 9. How do streams work, and when don't you use them?
Intermediate operations such as `filter` and `map` are lazy; the terminal one starts the work, and elements pass one by one, so `findFirst` can stop early. A stream is single use. I don't use one when a plain loop is easier to read, when I need checked exceptions or side effects, and I use parallel streams only for measured CPU-bound work, since they share the common pool.

### 10. How does garbage collection work, and can Java leak memory?
The collector marks what is reachable from the roots (stacks, static fields, threads) and frees the rest. The heap has generations, because most objects die young; G1 is the default, ZGC is for very short pauses. A leak is something still reachable that nobody needs: a static map without a limit, a listener that stays registered, a `ThreadLocal` on a pooled thread.

### 11. What does synchronized do, and how is volatile different?
`synchronized` lets one thread at a time into the code guarded by the same lock, and makes its writes visible to the next one. `volatile` gives only visibility and ordering for one field, so it fits a stop flag, not `count++`. For a single counter I use `AtomicInteger`, for a map `ConcurrentHashMap` with `merge` or `computeIfAbsent`.

### 12. What are virtual threads, and what do they change?
Threads that the JVM manages itself, final since Java 21. While one waits for I/O it leaves its carrier thread to others, so a server can run one thread per request for a great many requests with plain blocking code. They don't speed up calculations, they shouldn't be pooled, and a weak downstream service then needs a semaphore as protection. In Spring Boot it is one property.

### 13. What is a Spring bean, and which scopes are there?
An object the container creates, wires and manages. The default scope is singleton: one per application, shared by all threads, so it must be stateless. Others are prototype, and request and session in web applications. A prototype injected into a singleton is created only once; an `ObjectProvider` gives a new one each time.

### 14. Why constructor injection?
The fields can be final, the object is complete once it exists, a unit test can create it with plain `new` and fakes, and a constructor with ten parameters shows that the class does too much. With field injection you see none of that.

### 15. What does @SpringBootApplication do, and how does auto-configuration work?
It combines a configuration class, component scanning from its package downwards, and auto-configuration. Auto-configurations are classes with conditions: "if this class is on the class path and there is no such bean yet, create one". So a starter plus a few properties gives a working `DataSource`, and my own bean replaces the default. The `conditions` report, with `--debug`, shows why something was or wasn't configured.

### 16. How do you handle errors in a REST API with Spring?
Services throw domain exceptions, and one `@RestControllerAdvice` maps them: 404, 409, 400 with the field errors, as `ProblemDetail` (RFC 9457). It extends `ResponseEntityExceptionHandler`, so Spring's own errors keep their statuses. Anything unexpected is logged with its stack trace and answered with a plain 500 without details.

### 17. When does @Transactional not work?
When the method is called from the same class, because the call doesn't pass through the proxy; when it is private; when the exception is a checked one, since only unchecked ones roll back by default; and when I catch the exception inside the method. I put the method in another bean and set `rollbackFor` where needed.

### 18. What is the difference between authentication and authorization in Spring Security?
Authentication finds out who it is; without it the answer is 401. Authorization decides what they may do; 403. Both happen in a chain of filters before the controller. In the `SecurityFilterChain` the first matching rule wins, so special rules come before general ones. For a stateless API with bearer tokens I switch off sessions and CSRF protection.

## Scenarios

### 19. The page with 200 orders takes four seconds in production. On your laptop it was fast. What do you do?
I'd look at the SQL first: log it, or count the statements in a test. One query for the orders and then 200 for the customers is N+1. The cure is a fetch join, an `@EntityGraph`, or a query straight into a DTO, plus paging. If the number of statements is fine, I'd read the plan with `EXPLAIN ANALYZE` and look for a missing index. On the laptop it was fast because there were ten orders and no network between.

### 20. Users sometimes see another user's name in the header. It happens only under load. What could it be?
Data of one request sits in something shared: a field in a singleton service or controller, a static variable, or a `ThreadLocal` that isn't cleared, so the next request on the pooled thread finds the old value. I'd search for mutable fields in beans, pass the user as a parameter or use the security context, and clear every `ThreadLocal` in a `finally`. It is a security incident, so I'd report it at once too.

### 21. The service gets slower over days until it is restarted. How do you find out why?
I'd look at the heap after full collections: if that line climbs, it is a leak. I'd take a heap dump (`jcmd <pid> GC.heap_dump`), open it in Eclipse MAT and look for what dominates the heap and which path keeps it alive, often a static cache without a limit. If the heap is fine, I'd check threads, database connections and open files. Meanwhile a restart buys time, and I'd set `-XX:+HeapDumpOnOutOfMemoryError`.

### 22. The application hangs: no errors, no CPU use, requests time out. What now?
A thread dump, twice, some seconds apart, with `jcmd <pid> Thread.print`. It names a deadlock if there is one. More often all threads wait at the same place: for a connection from the pool, because connections leak or transactions include slow remote calls, or for a service without a timeout. Then the fix is a timeout, shorter transactions, or closing what leaks, not simply a bigger pool.

### 23. An order is saved, but the email service was down and the caller got an error. The order must not be half done. How do you design it?
First I decide what belongs together. The order and its lines go in one transaction. A remote call doesn't: it can't be rolled back, and it would hold a database connection while it waits. So in the same transaction I store "email to send" in an outbox table, and a separate job sends it, with retries. Sending can happen twice, so the receiver or the message id must make that harmless.

### 24. Two people edit the same record, and the second save overwrites the first. How do you prevent that?
Optimistic locking: a `@Version` field in the entity. Hibernate adds the version to the `UPDATE`, and if no row matches, it throws an `OptimisticLockException`, which I answer with 409, so the client can load the new state. The version travels with the DTO, or as an ETag. A pessimistic lock (`SELECT … FOR UPDATE`) I'd use only when conflicts are frequent and the work is short.

### 25. You take over a service with 40 @SpringBootTests, and the build takes 15 minutes. What would you change?
I'd see how often the context starts: each different set of mocks or properties makes a new one. I'd bring the tests to a few shared configurations, move rules into plain JUnit tests without Spring, use `@WebMvcTest` for controllers and `@DataJpaTest` for queries, and keep a handful of full tests with Testcontainers. Then I'd check for `Thread.sleep` and `@DirtiesContext`, which are often there to hide a problem between tests.
