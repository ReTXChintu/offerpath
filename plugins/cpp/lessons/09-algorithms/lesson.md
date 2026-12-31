---
id: algorithms
title: Lambdas and algorithms
order: 9
minutes: 18
interviewWeight: 2
topics: [c++, lambdas, captures, algorithms, std::sort, std::function, stl algorithms]
---

## concept
A C++ **lambda** is an unnamed function object, like an arrow function in JavaScript:

```cpp
auto is_even = [](int x) { return x % 2 == 0; };
```

The big difference is the square brackets. A JavaScript closure captures the variables around it automatically, by reference, and the garbage collector keeps them alive. A C++ lambda captures **only what you list**, and you choose **how**: a copy, or a reference whose lifetime is your problem.

| Capture | Meaning |
|---|---|
| `[]` | nothing |
| `[x]` | a **copy** of `x`, made when the lambda is created |
| `[&x]` | a **reference** to `x`: valid only while `x` lives |
| `[=]`, `[&]` | everything used, by copy or by reference |
| `[this]` | the current object's pointer |
| `[p = std::move(ptr)]` | a new variable initialised from an expression (how to capture a move-only object) |

## step captures
title: Capture by value or by reference
kind: code
lang: cpp
check: lib
minutes: 8

### concept
A lambda that captures by reference must not outlive what it refers to. Returning one from a function is the classic mistake:

```cpp
std::function<int()> make_counter(int start) {
  int count = start;
  return [&count]() { return ++count; };    // count dies when make_counter returns
}
```

The returned lambda holds a reference to a dead local. Calling it reads and writes stack memory that now belongs to someone else: undefined behaviour, the same bug as returning a pointer to a local in C.

The fix is to capture **by value**, so the lambda carries its own copy. A by-value capture is `const` inside the lambda by default; add **`mutable`** to let the lambda change its copy:

```cpp
return [count]() mutable { return ++count; };
```

Each lambda object then has its own `count`, exactly like a JavaScript closure created per call.

Rule of thumb: capture **by reference** when the lambda is used right away and goes no further (a predicate for `std::sort`, a callback that runs before the function returns). Capture **by value** when the lambda is stored, returned, or handed to another thread.

`std::function<int()>` is a wrapper that can hold any callable with that signature. It may allocate and adds an indirect call; a parameter that just takes a callable is cheaper as a template or `auto`.

### interview
A lambda captures only what I list, by copy or by reference. A by-reference capture dangles if the lambda outlives the variable, so I capture by value for anything that is stored, returned or run later, with mutable if the lambda must change its copy, and an init-capture to move something in. By reference is fine for a lambda used immediately, such as a predicate passed to an algorithm.

### task
Both factories return lambdas that refer to locals that are gone.

- `make_counter(start)` returns a function that gives `start + 1`, then `start + 2`, and so on. Two counters must not share their count.
- `make_multipliers(n)` returns `n` functions; the one at index `i` multiplies its argument by `i + 1`.

### hints
1. Both lambdas capture a local variable by reference, and both are returned out of the function where that variable lives.
2. Capture the variable by value instead, so each lambda owns a copy.
3. The counter changes its copy on every call. A by-value capture is read-only unless the lambda is marked mutable.

## step algorithms
title: Algorithms instead of loops
kind: code
lang: cpp
check: lib
minutes: 10

### concept
`<algorithm>` and `<numeric>` hold about a hundred functions that work on **iterator ranges**. You know most of them from JavaScript under other names:

| JavaScript | C++ |
|---|---|
| `arr.filter(f).length` | `std::count_if(v.begin(), v.end(), f)` |
| `arr.some(f)` / `arr.every(f)` | `std::any_of` / `std::all_of` |
| `arr.find(f)` | `std::find_if` (returns an iterator; `end()` when not found) |
| `arr.map(f)` | `std::transform(v.begin(), v.end(), std::back_inserter(out), f)` |
| `arr.reduce(f, init)` | `std::accumulate(v.begin(), v.end(), init, f)` |
| `arr.sort(cmp)` | `std::sort(v.begin(), v.end(), less)` |

Two things are different and are asked about:

**The comparator of `std::sort` returns a `bool`: "does `a` go before `b`?"** It must be a **strict weak ordering**: `less(a, a)` is false, and `less(a, b)` and `less(b, a)` are never both true. Writing `<=` or `>=` breaks that for equal elements, and `std::sort` may then read outside the range and crash. In this lab the library checks the comparator and says so.

```cpp
std::sort(players.begin(), players.end(), [](const Player& a, const Player& b) {
  if (a.score != b.score) return a.score > b.score;   // higher score first
  return a.name < b.name;                             // then by name
});
```

**`std::accumulate`'s result has the type of its initial value.** `std::accumulate(v.begin(), v.end(), 0)` adds doubles into an `int` and drops the fractions; write `0.0`.

Why use them: the name says what the loop does, there is no index to get wrong, and they are already tested. `std::sort` is O(n log n) and not stable; `std::stable_sort` keeps equal elements in order.

### interview
I prefer the standard algorithms to hand-written loops: count_if, any_of, find_if, transform, accumulate, sort. They state intent and remove off-by-one errors. A sort comparator must be a strict weak ordering, so less-than, never less-or-equal; otherwise the behaviour is undefined. accumulate returns the type of its initial value, so I start from 0.0 for doubles. sort is n log n and unstable; stable_sort preserves the order of equal elements.

### task
Rewrite the four functions with standard algorithms and lambdas, and fix them where they are wrong:

- `count_passing(players, pass_mark)`: how many players have a score of at least `pass_mark`. Use `std::count_if`.
- `names_of(players)`: the names, in order. Use `std::transform`.
- `average_score(players)`: the mean score as a `double` (0 for no players). Use `std::accumulate`.
- `rank(players)`: sort by score, highest first; equal scores by name, A to Z. Use `std::sort`.

### hints
1. count_if takes the range and a lambda that says whether one player passes. The lambda needs the pass mark: capture it.
2. For average_score, accumulate with a lambda that adds one player's score to the running total. Start the total as a double, or the division is an integer division.
3. The comparator must return false for two equal players. Compare the scores with greater-than, and only when they are equal compare the names with less-than.
