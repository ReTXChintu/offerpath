---
id: types-and-strings
title: Types, equality and strings for TypeScript developers
order: 1
minutes: 20
interviewWeight: 3
topics: [java, int, long, bigdecimal, integer, boxing, autoboxing, string, stringbuilder, string pool, null]
---

## concept
Every code step is one Java file, compiled as `Main.java` and run on a real Java 25 that comes with this plugin; nothing on your computer is used or changed. Compile errors show with your own line.

What is a convenience of the lab: all classes of a step sit in one editor. In a real project each `public` class has its own file with the same name (`JobService.java`) in a folder that matches its `package`, and Maven or Gradle builds it. The Spring lessons start the real Spring Boot, but with a small in-memory database (H2) instead of the PostgreSQL or Oracle a company runs, and there is no server to deploy to. Practising here is not the same as years of Java at work, so say in an interview what you did: "I come from TypeScript and Node, and I have built Spring Boot APIs in practice projects".

Newer features have their Java version beside them, because many companies are still on 17 or 21.

## step numbers
title: int, long and BigDecimal
kind: code
lang: java
check: lib
minutes: 5

### concept
Java looks like TypeScript, but its types are real: they exist at run time, and there is no `any`.

| TypeScript | Java |
|---|---|
| `let n: number = 5` | `int n = 5;` |
| `const city = 'Pune'` | `final var city = "Pune";` (`var` infers the type, `final` forbids a new value) |
| `'a'` or `"a"` | `"a"` is a `String`, `'a'` is a `char` |
| `function add(a: number, b: number)` | `static int add(int a, int b)`: every method lives in a class |
| `console.log(x)` | `System.out.println(x)` |

There are eight **primitive** types. You need four of them most days: `int` (32 bits, up to about 2.1 billion), `long` (64 bits), `double` and `boolean`.

Two traps come from arithmetic:

- **The operands decide the type of the result.** `int * int` is an `int`, also when you store it in a `long`. Past 2.1 billion it **wraps around to a negative number, without an error**. `7 / 2` is `3`.
- `double` is the same binary fraction as a JavaScript number, so `0.1 + 0.2` is not `0.3`. For **money** use `BigDecimal`:

```java
BigDecimal price = new BigDecimal("99.90");           // from a String, never from a double
BigDecimal two = price.multiply(new BigDecimal("2"));  // a new object: BigDecimal never changes
BigDecimal shown = two.setScale(2, RoundingMode.HALF_UP);
```

### interview
Arithmetic in Java follows the operand types, so int times int overflows silently even if I assign it to a long; I widen one operand first, or use Math.multiplyExact when an overflow must be an error. For money I use BigDecimal built from strings with an explicit rounding mode, because double can't hold values like 0.1 exactly.

### task
Complete the class `Pay`:

1. `yearlyPaise(int monthlyPaise)` returns twelve months of pay as a `long`. It must be right for a big salary too: 200,000,000 paise a month is 2,400,000,000 a year.
2. `withGst(BigDecimal price)` returns the price plus 18% GST, with 2 decimals, half rounded up.

### hints
1. The multiplication happens before the result is stored. Which type does it have when both numbers are an int?
2. Make one of the two factors a long: a number literal can end in the letter L.
3. Adding 18% is one multiplication by 1.18, written as a BigDecimal made from a string. Set the scale at the end, with a RoundingMode.

## step integer-cache
title: "Predict: == on Integer"
kind: predict
minutes: 2
answer: 2

### concept
Each primitive has a class beside it: `int` and `Integer`, `long` and `Long`. Collections hold objects only, so it is `List<Integer>`, never `List<int>`. Java converts between the two by itself: **boxing** (`int` to `Integer`) and **unboxing**.

On primitives `==` compares the values. On objects, and an `Integer` is an object, `==` asks **"is it the same object?"**, like `===` on two JavaScript objects.

To save memory, boxing reuses ready-made objects for −128 to 127. Outside that range each boxing may make a new object.

### interview
Double equals on two Integer variables compares references. It seems to work for small numbers because values from minus 128 to 127 come from a cache, and then fails in production with bigger ids. I compare boxed values with equals, or unbox them first.

### task
What does this print?

```java
Integer a = 100, b = 100;
Integer c = 1000, d = 1000;
System.out.println((a == b) + " " + (c == d) + " " + c.equals(d));
```

### choices
1. `true true true`
2. `false false true`
3. `true false true`
4. `true false false`

### why
100 comes from the Integer cache, so `a` and `b` are the same object. 1000 is outside it, so `c` and `d` are two objects and `==` is `false`, while `equals` compares the numbers inside. This bug passes every test with small ids.

## step equals-and-null
title: equals, == and null
kind: code
lang: java
check: lib
minutes: 5

### concept
`==` on objects compares **references**; `equals` compares **content**. Strings are objects too:

```java
String typed = scanner.nextLine();
typed == "admin"          // false, even when the user typed admin
typed.equals("admin")     // true
"admin".equals(typed)     // true, and no crash when typed is null
```

Every variable of an object type can be `null`; the compiler does not warn you as TypeScript's `strict` does. Calling a method on `null` throws a `NullPointerException` (NPE). One hidden call is **unboxing**: `int n = map.get("x")` crashes when the map has no `"x"`, because `get` returned `null`.

Two helpers: `Objects.equals(a, b)` compares and accepts null on both sides, and `map.getOrDefault(key, 0)`.

### interview
I compare objects with equals and keep double equals for primitives and enums. When either side can be null I use Objects.equals. Unboxing a null Integer throws a NullPointerException, which is easy to miss because the line shows no method call, so I use getOrDefault or an Optional at that point.

### task
The class `Roles` works in small tests and fails in real life. Repair it:

1. `sameRole(a, b)`: true when both texts are equal, also when **both are null**. No crash when only one is.
2. `count(ids, wanted)`: how many ids equal `wanted`, for numbers of any size. The list may hold `null`; those never count, and neither does a `wanted` of `null`.
3. `visits(byUser, user)`: the visits of that user, or 0 when the user isn't in the map.

### hints
1. All three methods have one of the two traps of this step. Look at each comparison and ask: are these primitives or objects?
2. The class java.util.Objects has a null-safe equals for the first method.
3. In the third method the crash comes from turning a missing value into an int. The map can give you a value of your choice when the key is missing.

## step strings
title: Strings never change
kind: code
lang: java
check: lib
minutes: 6

### concept
A `String` is **immutable**: every method returns a new one, so `name.trim();` on a line of its own does nothing. That makes strings safe to share between threads and to use as map keys, and lets Java keep one copy of each literal (the **string pool**).

The cost: `text += line` in a loop copies everything written so far, again and again. For 10,000 lines that is about 2 billion characters for a text of 400,000. A **`StringBuilder`** is a buffer that grows:

```java
StringBuilder sb = new StringBuilder();
for (String s : parts) sb.append(s).append('\n');
return sb.toString();
```

(One `a + b + c` in a single expression is fine; the compiler handles it.)

Useful methods: `strip()`, `isBlank()`, `split(regex)`, `toLowerCase()`, `replaceAll(regex, text)`, `String.join(", ", list)`, `"%s: %d".formatted(name, n)`, `charAt(i)`, `substring(from, to)`. Text blocks (Java 15) are written with `"""`.

### interview
Strings are immutable, which makes them thread-safe, good map keys and shareable in the string pool. Because each concatenation makes a new string, building text in a loop with plus-equals is quadratic; I use a StringBuilder, or String.join for a list. StringBuffer is the old synchronized version, which I don't need.

### task
Complete the class `Text`:

1. `slug(title)`: `"  Senior Java Developer (Remote) "` becomes `"senior-java-developer-remote"`: lower case, each run of characters other than `a`-`z` and `0`-`9` becomes **one** `-`, and none at the start or the end.
2. `report(lines)`: each line numbered from 1 and ended by a newline: `"1. first\n2. second\n"`. The checks try it with 10,000 lines and look at how much memory it takes.

### hints
1. For the slug, do it in steps: lower case, then replace every run of other characters with one hyphen by a regular expression, then take the hyphens off both ends.
2. A plus after a character class in a regular expression means one or more of them.
3. The starter's report is right but copies the whole text for each line. Keep one StringBuilder outside the loop.
