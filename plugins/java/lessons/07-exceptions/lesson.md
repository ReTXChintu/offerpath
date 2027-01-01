---
id: exceptions
title: Exceptions and resources
order: 7
minutes: 12
interviewWeight: 3
topics: [java, exceptions, checked exception, unchecked exception, runtimeexception, try-with-resources, autocloseable, finally, exception chaining]
---

## step translate
title: Checked, unchecked and the cause
kind: code
lang: java
check: lib
minutes: 6

### concept
In TypeScript a function never says that it can throw. Java has two kinds:

- **Checked** exceptions (`IOException`, `SQLException`): the compiler makes the caller catch them or write `throws IOException`. Meant for trouble from outside that a caller can handle.
- **Unchecked** exceptions (`RuntimeException` and its subclasses, such as `IllegalArgumentException` and `NullPointerException`): no duty to declare them. Meant for bugs and for errors that only a top-level handler deals with.

(`Error`, such as `OutOfMemoryError`, is for the JVM: don't catch it.)

Modern code, Spring included, prefers unchecked exceptions. A service catches the low-level one at the border and **translates** it into its own, with the old one as the **cause**:

```java
try {
    return files.read(path);
} catch (IOException e) {
    throw new ReportException("Can't read report " + id, e);     // e is the cause: keep it!
}
```

Without the second argument the stack trace of the real problem is lost. Worse is an empty `catch`, or a `return null` in it.

### interview
Checked exceptions must be handled or declared and suit recoverable, external problems; unchecked ones extend RuntimeException and are for bugs or failures that only a global handler can answer. In services I translate low-level exceptions into domain ones and always pass the original as the cause. I never swallow an exception, and I catch the most specific type I can handle.

### task
`ResumeStore.load(id)` reads a file through `FileSource.read(path)`, which throws an `IOException`. Today it swallows everything and returns `null`.

1. Write the unchecked `ResumeException`, with a constructor for a message and a cause.
2. When the source throws a `FileNotFoundException`, `load` returns an **empty Optional**: that is a normal answer.
3. Any other `IOException` becomes a `ResumeException` with the message `Can't load resume <id>` and the original as its cause.
4. Everything else, such as a `NullPointerException`, is a bug: let it through untouched.

### hints
1. An exception is unchecked when its class extends RuntimeException. The constructor hands both arguments to the parent.
2. You can have several catch blocks. FileNotFoundException is a kind of IOException, so the order matters: the special one first.
3. The last point asks for less code, not more: don't catch Exception.

## step try-with-resources
title: try-with-resources
kind: code
lang: java
check: lib
minutes: 6

### concept
The garbage collector frees memory, but not files, sockets and database connections. Someone must call `close()`, also when an exception flies. **try-with-resources** does it for every `AutoCloseable`:

```java
try (var connection = pool.open();
     var statement = connection.prepare(sql)) {
    return statement.run();
}                                     // closes statement, then connection, whatever happened
```

- Resources close in **reverse order**, before any `catch` or `finally` of the same `try` runs.
- If the body throws and `close()` throws as well, you get the body's exception; the other hangs on it as a **suppressed** exception (`e.getSuppressed()`). In the old `finally { x.close(); }` the second one replaced the first, and the real error was gone.

A related trap: a `return` or `throw` inside `finally` replaces the result or the exception of the `try`. Don't write one there.

### interview
try-with-resources closes every AutoCloseable in reverse order, also when the body throws, and keeps a failure in close as a suppressed exception instead of hiding the first one. I use it for connections, streams and files. A leaked connection doesn't fail at once; the pool runs empty under load and everything waits, so I never close by hand at the end of a method.

### task
`Export.copy(pool)` reads all rows from one connection and writes them to another. Under errors it leaks both.

1. Use try-with-resources for the two connections, opened in this order: `"read"`, then `"write"`.
2. Both must be closed in every case: when it works, when reading or writing fails, and when the second one can't be opened.
3. The original exception must reach the caller. The method returns the number of rows.

### hints
1. Both connections can be declared in the brackets of one try, separated by a semicolon.
2. The body stays as it is, without the two calls to close. You need no catch and no finally.
