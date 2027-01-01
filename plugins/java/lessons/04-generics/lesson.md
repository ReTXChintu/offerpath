---
id: generics
title: Generics, wildcards and erasure
order: 4
minutes: 10
interviewWeight: 2
topics: [java, generics, wildcard, pecs, type erasure, bounded type, invariance]
---

## step wildcards
title: Bounds and wildcards
kind: code
lang: java
check: lib
minutes: 7

### concept
Generics look the same as in TypeScript, with one big difference. In TypeScript a `Dog[]` is accepted where an `Animal[]` is asked for. In Java a `List<Dog>` is **not** a `List<Animal>` (generics are **invariant**), because then this would be allowed:

```java
List<Dog> dogs = new ArrayList<>();
List<Animal> animals = dogs;     // ✗ doesn't compile, luckily
animals.add(new Cat());          // otherwise: a cat among the dogs
```

A **wildcard** opens a parameter in one direction:

- `List<? extends Animal>`: a list of some kind of animal. You can **read** animals from it, but add nothing. It is a **producer**.
- `List<? super Dog>`: a list that can hold dogs (`Dog`, `Animal` or `Object`). You can **add** dogs, but reading gives only `Object`. It is a **consumer**.

The rule is **PECS: Producer Extends, Consumer Super**. A **bound** on a type parameter asks for abilities: `<T extends Comparable<T>>` is a `T` that can be compared with another `T`.

```java
static <T> void copy(List<? extends T> from, List<? super T> to) {
    for (T item : from) to.add(item);
}
```

### interview
Java generics are invariant: a List of Integer is not a List of Number, because you could then add a Double to it. For flexible parameters I use wildcards by the PECS rule: extends when I only read from the collection, super when I only write to it. If I do both, I use the exact type. Bounds like T extends Comparable let me call methods on T.

### task
The three methods work, but only for callers with exactly these types. Change the **signatures** (the bodies can stay), so that:

1. `sum` accepts a list of any numbers: `List<Integer>`, `List<Double>`, …
2. `addDefaults` accepts any list that can hold an `Integer`: `List<Integer>`, `List<Number>`, `List<Object>`
3. `max` works for every type that can be compared with itself, such as `String` and `LocalDate`, and returns that type

### hints
1. Decide for each parameter: does the method take values out of it, or put values in?
2. The first list is a producer of numbers, the second a consumer of integers. The PECS rule gives you the word for each.
3. For the third, declare a type parameter before the return type, and give it a bound, so that compareTo exists on it.
4. If only the dates are refused: a LocalDate can be compared with its parent type, ChronoLocalDate, not just with itself. So the bound should accept a Comparable of T or of something above T. A Comparable takes values in, which makes it a consumer.

## step erasure
title: "Predict: erasure"
kind: predict
minutes: 3
answer: 0

### concept
Generics are checked by the compiler and then removed. This is **type erasure**: in the compiled class a `List<String>` is just a `List`, and the compiler has put casts where you read from it. (TypeScript removes all types; Java keeps the classes and loses only what is between `<` and `>`.)

### interview
Type arguments exist only at compile time. At run time a List of String and a List of Integer are the same class, so I can't write instanceof List of String, new T() or overloads that differ only in the type argument. When a library needs the type at run time, I pass a Class object or a type token, as Jackson's TypeReference does.

### task
What does this print?

```java
List<String> names = new ArrayList<>();
List<Integer> ids = new ArrayList<>();
System.out.println(names.getClass() == ids.getClass());
```

### choices
1. `true`
2. `false`
3. It doesn't compile, because the types are different

### why
Both are plain `ArrayList` objects at run time; the type arguments were erased. That is also why `if (names instanceof ArrayList<Integer>)` is refused by the compiler: there would be nothing to ask at run time.
