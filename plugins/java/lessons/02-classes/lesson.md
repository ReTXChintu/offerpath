---
id: classes
title: Records, interfaces and sealed types
order: 2
minutes: 19
interviewWeight: 3
topics: [java, class, record, interface, abstract class, default method, sealed, pattern matching, switch, enum, encapsulation, polymorphism]
---

## step records
title: A record that can't be wrong
kind: code
lang: java
check: lib
minutes: 6

### concept
A **record** (Java 16) is a class for data. One line gives you private final fields, a constructor, accessors, `equals`, `hashCode` and `toString`:

```java
record Point(int x, int y) {}

var p = new Point(2, 3);
p.x();                          // an accessor, not getX()
p.equals(new Point(2, 3));      // true: records compare by content
```

Unlike a TypeScript type, a record exists at run time and can refuse bad values. The **compact constructor** has no parameter list; it runs before the fields are set, and may check or replace the values:

```java
record Range(int from, int to) {
    Range {
        if (from > to) throw new IllegalArgumentException("from is after to");
    }
}
```

A record's fields never change, but a `List` inside it still can: whoever passed it in keeps a reference. `List.copyOf(list)` makes an unmodifiable copy (a **defensive copy**), so the record is really immutable.

To "change" a record you make a new one, as you do with `{ ...job, salary }`. There is no built-in `with` yet, so you write a small method.

### interview
I use records for data: DTOs, value objects and results. They give me the constructor, accessors, equals and hashCode, and I validate in the compact constructor so an invalid object can't exist. Records are only shallowly immutable, so I copy lists with List.copyOf. They can't extend a class, and I don't use them as JPA entities, because an entity needs a no-argument constructor and changing state.

### task
Finish the record `JobPost`:

1. A `title` that is null or blank, or a negative `salary`, throws an `IllegalArgumentException`. The title is stored without spaces at its ends.
2. Changing the list that was passed in later must not change the job, and `job.skills().add(...)` must fail.
3. `withSalary(int)` returns a new job with that salary; the old one stays as it is.

### hints
1. All of the checking goes in a compact constructor: the record's name and braces, without a parameter list.
2. In a compact constructor you may assign to the parameter names; the fields are set from them afterwards. That is how you strip the title and copy the list.
3. withSalary calls the ordinary constructor with two of this record's own values and the new salary.

## step interfaces
title: Program to an interface
kind: code
lang: java
check: lib
minutes: 6

### concept
An **interface** says what an object can do. In TypeScript any object with the right shape fits; in Java a class must say so: `class EmailNotifier implements Notifier`. This is **nominal** typing.

```java
interface Shape {
    double area();                                   // to be written by each class
    default boolean biggerThan(Shape other) {        // a default method: shared code
        return area() > other.area();
    }
}
```

A class can implement many interfaces but extend only one class. An **abstract class** can also hold fields and a constructor; use it when the subclasses really share state. Otherwise prefer an interface, and give an object its helpers through the constructor (**composition**) instead of inheriting them.

An interface with exactly one abstract method is a **functional interface**, so a lambda can stand in for it: `Shape unit = () -> 1.0;`.

Code that depends on the interface doesn't know which class it gets. That is what makes it testable, and it is what Spring's injection is built on.

### interview
I program to interfaces: a service takes a Notifier in its constructor and doesn't care whether it is email, SMS or a fake in a test. An interface describes a capability and a class can implement many; an abstract class is for shared state and code in a close family, and you can extend only one. Interfaces can have default methods since Java 8, so I rarely need abstract classes.

### task
1. Give `Notifier` a **default** method `sendAll(List<String> people, String text)` that sends the text to each person.
2. Write the class `RetryingNotifier implements Notifier`. It wraps another notifier: `new RetryingNotifier(inner, 3)` tries `inner.send(...)` up to 3 times while it throws a `RuntimeException`. When the last try fails too, that exception goes on to the caller.

Wrapping an object in another one with the same interface is the **decorator** pattern.

### hints
1. The default method can call send, although the interface doesn't know who will write it.
2. The wrapper keeps the inner notifier and the number of tries in two private final fields, set by its constructor.
3. Loop over the attempts. A send that works ends the method; in the catch, throw on only when this was the last attempt.

## step sealed
title: Sealed types and an exhaustive switch
kind: code
lang: java
check: lib
minutes: 6

### concept
You know this from TypeScript as a **discriminated union**. In Java it is a `sealed` interface (Java 17): only the types it permits may implement it.

```java
sealed interface Payment permits Card, Upi {}
record Card(String last4, boolean credit) implements Payment {}
record Upi(String id) implements Payment {}

String show(Payment p) {
    return switch (p) {
        case Card(String last4, boolean credit) when credit -> "Credit card " + last4;
        case Card c -> "Debit card " + c.last4();
        case Upi(var id) -> "UPI " + id;
    };
}
```

- `case Card c` is a **type pattern**; `case Card(String last4, …)` is a **record pattern** that takes the record apart (both in a `switch` since Java 21; `if (p instanceof Card c)` works since 16).
- `when` adds a condition. The first case that fits wins, so the special one comes first.
- There is no `default`. The compiler knows every permitted type, so when someone adds a new one, each switch that forgot it **stops compiling**. A `default` would hide that.

### interview
A sealed interface lists its allowed implementations, so together with records it gives me what a discriminated union gives me in TypeScript. A switch over it is checked for exhaustiveness: I leave out the default on purpose, so adding a new case makes the compiler show me every place to update. Pattern matching in switch is final since Java 21.

### task
An application ends in one of three ways. Write `Outcomes.describe(outcome)` as **one switch expression** without a `default`:

- `Rejected(reason)`: `"Rejected: <reason>"`; with a blank reason: `"Rejected without a reason"`
- `Interview(round, online)`: `"Round <round>, online"` or `"Round <round>, at the office"`
- `Offer(salary)`: `"Offer: <salary>"`

`Offer` is not one of the permitted types yet: add it, as a record with an `int salary`.

### hints
1. Add the new record first, and name it in the permits list. Read what the compiler then says about the switch.
2. The blank reason is the same type with an extra condition: a case with when, placed before the general one.
3. For the interview, one case is enough: the two texts differ by a condition you can write inside the expression.
