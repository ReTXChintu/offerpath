---
id: testing
title: "Testing: JUnit and Mockito"
order: 11
minutes: 16
interviewWeight: 3
topics: [java, junit, junit 5, mockito, unit testing, parameterized test, mock, assertthrows, assertj]
---

## concept
In these steps **you write the tests**. They run twice: on the correct code, where all must pass, and on copies with one planted bug each, where at least one must fail. A test that catches no bug is no test.

## step junit
title: JUnit and parameterized tests
kind: code
lang: java
check: lib
minutes: 8

### concept
Everybody says "JUnit 5"; version 6 (2025) has the same annotations and needs Java 17. Compared with Jest:

| Jest | JUnit |
|---|---|
| `test('adds', () => …)` | `@Test void adds() { … }` |
| `expect(x).toBe(3)` | `assertEquals(3, x)`: the **expected value comes first** |
| `expect(() => f()).toThrow(E)` | `assertThrows(E.class, () -> f())` |
| `test.each([...])` | `@ParameterizedTest` with `@CsvSource` or `@ValueSource` |
| `beforeEach` | `@BeforeEach`; each test gets a **new instance** of the class |

```java
@ParameterizedTest
@CsvSource({
    "2026-01-05, 2026-01-05, 1",
    "2026-01-05, 2026-01-06, 2"})
void counts(LocalDate from, LocalDate to, int expected) {      // JUnit converts the text
    assertEquals(expected, Leave.workingDays(from, to));
}
```

Name a test by the case and the result. Cover the ordinary case, the **edges** (the first, the last, empty, exactly at the limit) and the errors. The class and its methods need no `public`.

The code under test:

```java
class Leave {
    /** The working days from `from` to `to`, both included. Saturday and Sunday are free. */
    static int workingDays(LocalDate from, LocalDate to)      // to before from: IllegalArgumentException

    /** May somebody with this many days left take that leave? */
    static boolean allowed(int daysLeft, LocalDate from, LocalDate to)
}
```

### interview
I write unit tests with JUnit: Test for a single case, ParameterizedTest with CsvSource for one rule over many inputs, assertThrows for errors. I test behaviour through the public method, pay attention to boundaries, and keep tests independent: JUnit makes a new instance per test method. To know whether tests are any good I'd rather look at mutation testing, for example with PIT, than at the coverage number alone.

### task
Write tests for `Leave` that pass on the correct code and catch the **5 planted bugs**. In January 2026 the 5th is a Monday, the 10th a Saturday and the 11th a Sunday.

Cover: a single day, a whole week, a Saturday and a Sunday, dates in the wrong order, and `allowed` with fewer, exactly enough and more days than needed.

### hints
1. One parameterized test with from, to and the expected number covers most of it: one line per case.
2. Test Saturday and Sunday in lines of their own; if both are only in one long range, you still see the bug, but not which day it is.
3. For allowed, the interesting case is the one in which the days left are exactly the days needed.

## step mockito
title: Mocks with Mockito
kind: code
lang: java
check: lib
minutes: 8

### concept
A unit test replaces what a class depends on, like `jest.fn()`. **Mockito** makes an object for an interface or a class:

```java
JobRepository repository = mock(JobRepository.class);
when(repository.find(7)).thenReturn(Optional.of(job));      // stub an answer

service.close(7);

verify(repository).save(any(Job.class));                    // called exactly once
verify(mailer, never()).send(anyString(), anyString());     // and this never
```

If you use one matcher (`any()`, `eq(…)`) in a call, all of its arguments must be matchers. An `ArgumentCaptor` catches an argument, so you can look into it.

Mock what crosses a border (database, mail, HTTP), not records and simple values. For time you need no mock: the service takes a `java.time.Clock`, and a test gives it `Clock.fixed(...)`.

The code under test:

```java
/** Reminds the candidate of a job. True when a mail went out. */
boolean remind(long jobId) {
    Job job = repository.find(jobId).orElseThrow(() -> new NoSuchElementException("No job " + jobId));
    LocalDate today = LocalDate.now(clock);
    if (job.closed()) return false;
    if (job.lastReminder() != null && today.isBefore(job.lastReminder().plusDays(3))) return false;
    mailer.send(job.email(), "Reminder: " + job.title());
    repository.save(job.remindedOn(today));
    return true;
}
```

`Job` is a record: `new Job(id, title, email, closed, lastReminder)`.

### interview
With Mockito I stub the collaborators with when and thenReturn and check the important interactions with verify, including never for things that must not happen. I mock only what crosses a border, and inject a fixed Clock instead of mocking time. If a test needs many mocks, the class does too much. In a Spring test, MockitoBean puts such a mock into the context.

### task
Test `ReminderService.remind` and catch the **5 planted bugs**. Cover:

- no such job: `NoSuchElementException`;
- a closed job: `false`, no mail, nothing saved;
- never reminded: `true`, one mail to the job's address, with the subject `Reminder: <title>`;
- the job is saved with today as its `lastReminder`;
- reminded 2 days ago: `false` and no mail; reminded exactly 3 days ago: a mail again.

### hints
1. Set up the two mocks, a fixed clock and the service in fields: each test gets new ones by itself.
2. A small method that stubs the repository with a job of your choice keeps the tests short.
3. A return value of true says nothing about the mail. Verify the call to the mailer with its exact arguments, and that it happened once.
4. The record that should be saved can be built in the test, because records compare by content.
