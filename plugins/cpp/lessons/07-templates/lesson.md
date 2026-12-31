---
id: templates
title: Templates and generic code
order: 7
minutes: 18
interviewWeight: 2
topics: [c++, templates, generic programming, type deduction, concepts]
---

## concept
TypeScript generics are erased: `function max<T>(a: T, b: T)` compiles to one JavaScript function, and `T` exists only for the type checker. A C++ **template** is a recipe from which the compiler **generates a separate function or class for every type it is used with** ("instantiation"). `max_of<int>` and `max_of<std::string>` are two different functions, each compiled and optimised for its type.

Consequences:

- **No run-time cost.** A `std::vector<int>` stores ints side by side; nothing is boxed.
- **Duck typing at compile time.** A template may use any operation on `T`. Whether `T` supports it is checked when the template is instantiated, so an error can appear deep inside the template's body.
- **Templates live in headers.** The compiler needs the full definition wherever a template is used.

## step function-templates
title: Function templates
kind: code
lang: cpp
check: lib
minutes: 9

### concept
```cpp
template <typename T>
const T& max_of(const T& a, const T& b) {
  return a < b ? b : a;
}

max_of(3, 7);                               // T deduced as int
max_of(2.5, 1.5);                           // T deduced as double
max_of<std::string>("pear", "apple");       // T given explicitly
```

The compiler **deduces** `T` from the arguments. Both arguments must give the same `T`: `max_of(1, 2.5)` does not compile (is `T` int or double?), unless you say `max_of<double>(1, 2.5)`.

A template can also deduce a **number**. The classic use is the size of an array, which only survives if the array is passed **by reference** (by value it decays to a pointer, as in C):

```cpp
template <typename T, std::size_t N>
std::size_t length_of(const T (&)[N]) { return N; }

int a[5];
length_of(a);       // T is int, N is 5
```

For containers, write the template over the **container type** and name the element type through it:

```cpp
template <typename Container>
typename Container::value_type sum_of(const Container& items) {
  typename Container::value_type total{};     // {} is zero for numbers, "" for std::string
  for (const auto& item : items) total += item;
  return total;
}
```

C++20 lets you say what a template needs with a **concept**, which turns a page of errors from inside the template into one line at the call:

```cpp
template <std::integral T>
T gcd_of(T a, T b);                 // only for integer types
```

### interview
A template is instantiated per type at compile time, so generic code has no run-time overhead, unlike type-erased generics. Type arguments are deduced from the call's arguments and must be consistent. Templates are duck typed: any operation on T is checked at instantiation. C++20 concepts let me state the requirements in the signature, which gives clear errors and lets overloads be chosen by constraint.

### task
The three functions only work for `int`. Make them templates:

- `max_of(a, b)`: the larger of two values of the same type, for any type that has `<`. It returns a `const` reference, not a copy.
- `sum_of(items)`: the sum of the elements of any container (a `std::vector<double>`, a `std::vector<std::string>`, a `std::list<int>`...), in the container's element type.
- `length_of(array)`: the number of elements of a built-in array of any element type.

### hints
1. Put a template line with one type parameter in front of max_of, and use that parameter for both arguments and the return type, as const references.
2. sum_of's template parameter is the container. Its element type is the container's value_type; start the total from a default-constructed value of that type.
3. length_of takes the array by reference to const, with two template parameters: the element type and the count. It returns the count.

## step class-template
title: "A class template: Stack<T>"
kind: code
lang: cpp
check: lib
minutes: 9

### concept
A class template is a class with type parameters. Every standard container is one.

```cpp
template <typename T>
class Stack {
 public:
  void push(T value) { items_.push_back(std::move(value)); }
  bool empty() const { return items_.empty(); }
 private:
  std::vector<T> items_;
};

Stack<int> numbers;
Stack<std::string> words;       // a different class, generated from the same recipe
```

Design points that interviewers look for in a container:

- **`push` takes the value and moves it in** (lesson 4), so pushing a temporary or a `std::move`d object never copies.
- **`top()` returns a `const T&`**; **`pop()` returns the value by value, moved out** of the container.
- **What happens when it is empty?** `std::vector::back()` on an empty vector is undefined behaviour. A container you write should define its behaviour: here, throw `std::out_of_range`. (The standard `std::stack` chose differently: its `pop()` returns nothing, and calling it on an empty stack is undefined.)
- Member functions of a class template are only instantiated **when they are called**. A `Stack<T>` whose `T` can't be compared still works, as long as nobody calls a member that compares.

### interview
A class template is instantiated per type argument, and its member functions only when used. For a container I take sink arguments by value and move them in, return references from accessors and moved values from removals, and I decide what an operation on an empty container does, usually throwing out_of_range rather than leaving it undefined.

### task
`Stack<T>` is a template already, but:

- `pop()` and `top()` on an empty stack are undefined behaviour. They must throw `std::out_of_range`.
- `push` copies its argument again, and `pop` copies the element out. Both must move.

### hints
1. Before touching the last element in pop and in top, test whether the stack is empty and throw std::out_of_range with a short message.
2. In push, the parameter is a named variable: move it into the vector.
3. In pop, move the last element into the local before removing it, then return the local by name.
