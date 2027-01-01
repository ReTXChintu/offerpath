---
id: equality
title: equals and hashCode
order: 3
minutes: 10
interviewWeight: 3
topics: [java, equals, hashcode, hashmap, hashset, comparable, object identity]
---

## step equals-hashcode
title: Write equals and hashCode together
kind: code
lang: java
check: lib
minutes: 7

### concept
JavaScript's `Set` and `Map` find an object only by its identity. Java's `HashSet` and `HashMap` ask the object itself, with two methods every class has:

1. `hashCode()` gives a number that picks the **bucket**.
2. `equals(other)` decides which entry in that bucket is the one.

What a class inherits from `Object` compares identity. To compare by content you override **both**, by this contract:

- equal objects **must** have the same hash code; different objects **may** share one (a collision);
- `equals` is reflexive, symmetric and transitive, and `x.equals(null)` is `false`;
- both use the **same fields**.

```java
@Override
public boolean equals(Object o) {
    return o instanceof Point p && p.x == x && p.y == y;   // false for null and other types
}

@Override
public int hashCode() {
    return Objects.hash(x, y);
}
```

Forget `hashCode` and two equal objects land in different buckets: the set keeps both, and `map.get` finds nothing. If all objects had the same hash code the map would still be right, only slow: every entry sits in one bucket.

The parameter is `Object`. With `equals(Skill other)` you make a second method, an overload that collections never call; `@Override` makes the compiler catch that.

### interview
Equal objects must have equal hash codes, because a HashMap uses the hash code to find the bucket and equals to find the entry inside it. If I override only equals, a set can hold two equal objects and a map lookup misses. I base both on the same fields, preferably ones that never change, and for plain data I use a record, which writes both for me.

### task
Two skills are the same when their **names** are equal without regard to upper and lower case (`"Java"` and `"java"`); the `years` don't matter. Write `equals` and `hashCode` for the class `Skill` so that sets and maps work.

### hints
1. Begin with the pattern from the idea: an instanceof with a variable, then the comparison. It also takes care of null and of other types.
2. String has a comparison that ignores case. For the hash code, first bring the name into one form, so equal skills give the same number.
3. Don't put the years in either method: two equal skills with different years would get different hash codes.

## step mutable-key
title: "Predict: a key that changes"
kind: predict
minutes: 3
answer: 1

### concept
A `HashSet` puts an object in a bucket **once**, by the hash code it has at that moment. It never looks again.

### interview
Keys of a HashMap and elements of a HashSet must not change in the fields that equals and hashCode use. Otherwise the object sits in the bucket of its old hash code and can't be found or removed any more, which is also a memory leak. Immutable keys, such as strings, records of immutable values or ids, avoid the problem.

### task
`Tag` is a class with a changeable `name`, and its `equals` and `hashCode` use that name. What does this print?

```java
Set<Tag> tags = new HashSet<>();
Tag t = new Tag("java");
tags.add(t);
t.setName("kotlin");
System.out.println(tags.contains(t) + " " + tags.size());
```

### choices
1. `true 1`
2. `false 1`
3. `false 0`
4. It throws a ConcurrentModificationException

### why
The set still holds the object, so its size is 1. But `contains` looks in the bucket for "kotlin", while the object lies in the one for "java". (With bad luck both names give the same bucket, and even then the stored hash code differs, so the answer stays `false`.)
