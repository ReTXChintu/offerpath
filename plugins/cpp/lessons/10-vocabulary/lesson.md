---
id: vocabulary
title: "optional, variant and string_view"
order: 10
minutes: 22
interviewWeight: 2
topics: [c++, c++17, std::optional, std::variant, std::string_view, vocabulary types]
---

## concept
C++17 added three small types that replace old, error-prone habits. In TypeScript terms:

| C++17 | Replaces | TypeScript equivalent |
|---|---|---|
| `std::optional<T>` | a magic value (`-1`), a `bool` plus an out-parameter, a null pointer | `T \| undefined` |
| `std::variant<A, B, C>` | a tagged union written by hand, a base class with one virtual function | a union `A \| B \| C` that knows which it is |
| `std::string_view` | `const std::string&` and `const char*` parameters | a read-only slice of a string |

They are called **vocabulary types**: they appear in function signatures and tell the reader what the function can return or accept.

## step optional
title: "optional: a value, or nothing"
kind: code
lang: cpp
check: lib
minutes: 8

### concept
How does a function say "there is no answer"? The old ways all have a hole: a magic value like `-1` or `0` can also be a real answer, an out-parameter with a `bool` is clumsy, and an exception is wrong for something that is expected to happen (bad user input).

`std::optional<T>` holds either a `T` or nothing:

```cpp
std::optional<int> parse_port(std::string_view text);

if (auto port = parse_port(input)) {     // true when it holds a value
  connect(*port);                        // * reads the value
}
int port = parse_port(input).value_or(8080);   // or a default
```

- Return `std::nullopt` (or `{}`) for "nothing", and just the value for "something".
- `*opt` on an empty optional is undefined behaviour; `opt.value()` throws `std::bad_optional_access` instead.
- An optional stores its value **inside itself**: no heap allocation.

For turning text into a number without exceptions, C++17 has **`std::from_chars`** (`<charconv>`). It reports how far it read and whether the number fit:

```cpp
int value = 0;
auto [end, error] = std::from_chars(text.data(), text.data() + text.size(), value);
bool ok = error == std::errc() && end == text.data() + text.size();   // parsed, and nothing left over
```

`std::stoi`, by comparison, throws on bad input, accepts leading spaces and stops quietly at the first non-digit (`"80abc"` gives 80).

### interview
I return std::optional when a function may have no result: it's explicit in the signature, has no magic values and no allocation. The caller tests it, reads it with star or value, or uses value_or for a default. Dereferencing an empty optional is undefined, value throws. For parsing I use from_chars, which doesn't throw and tells me whether the whole input was consumed and whether the number was in range.

### task
`parse_port` turns text into a TCP port number. The starter returns an `int`, throws on bad text, and accepts things it shouldn't.

Rewrite it to return `std::optional<int>`:

- the port when the **whole** text is a whole number from 1 to 65535;
- `std::nullopt` for anything else: empty text, letters, text after the number, spaces, a sign, a number out of range. It never throws.

Then write `port_or_default(text, fallback)`: the parsed port, or `fallback`.

### hints
1. The return type becomes an optional of int. Return std::nullopt for every kind of bad input, and the number itself otherwise.
2. std::from_chars reads digits from a range of chars into an int. It tells you where it stopped and whether there was an error; both must be right for the text to be a number and nothing else.
3. After parsing, check the range from 1 to 65535. port_or_default is one call of value_or on the result of parse_port.

## step variant
title: "variant: one of several types"
kind: code
lang: cpp
check: lib
minutes: 7

### concept
`std::variant<int, double, std::string>` holds **exactly one** of those types at a time, and remembers which. It is the type-safe version of the tagged union from C: the tag is built in, and reading the wrong alternative is an error, not garbage.

```cpp
using Value = std::variant<int, double, std::string>;

Value v = 42;                              // holds an int
v = std::string("hello");                  // now holds a string

std::holds_alternative<int>(v);            // false
std::get<std::string>(v);                  // "hello"
std::get<int>(v);                          // throws std::bad_variant_access
if (const int* n = std::get_if<int>(&v)) { /* only when it is an int */ }
```

To handle **every** alternative, use `std::visit` with a callable that accepts each type. A generic lambda with `if constexpr`, or an overload set, does it:

```cpp
std::string kind = std::visit([](const auto& value) -> std::string {
  using T = std::decay_t<decltype(value)>;
  if constexpr (std::is_same_v<T, int>) return "int";
  else if constexpr (std::is_same_v<T, double>) return "double";
  else return "text";
}, v);
```

The advantage over a chain of `holds_alternative` tests: when someone adds a fourth type to the variant, a visitor that doesn't handle it stops compiling, like an exhaustive `switch` on a TypeScript discriminated union.

When to choose a variant over a base class with virtual functions: when the set of types is **closed and known** (a JSON value, an AST node, a message type), and you add operations more often than types. It needs no heap allocation and no inheritance.

### interview
A variant is a type-safe union: it holds one of a fixed set of types and knows which. I read it with get_if or holds_alternative for a single case, and with std::visit to handle every case, which the compiler checks for completeness. get on the wrong alternative throws bad_variant_access. I use it for a closed set of types, like JSON values or parser tokens, instead of an inheritance hierarchy.

### task
A `Value` is an `int`, a `double` or a `std::string`. Fix the three functions:

- `kind_of(v)`: `"int"`, `"double"` or `"text"`;
- `as_number(v)`: the int or the double as a `double`; for text it throws `std::invalid_argument`;
- `count_text(values)`: how many of the values hold text.

The starter reads the int alternative whatever the value holds.

### hints
1. std::get of a type the variant does not hold throws. Ask first: holds_alternative tells you which type is inside.
2. For as_number, handle the int and the double one after the other, and throw std::invalid_argument when it is neither.
3. count_text counts the values for which holds_alternative of std::string is true.

## step string-view
title: "string_view: look, don't copy"
kind: code
lang: cpp
check: lib
minutes: 7

### concept
A function that takes `const std::string&` forces a `std::string` to exist. Called with a literal or a `char` buffer, a temporary string is built first: an allocation and a copy, just to read it. And `substr` returns a new string: another allocation.

`std::string_view` is a **pointer and a length** into characters that live somewhere else. It is two words in size, cheap to copy (pass it by value), and can be made from a `std::string`, a literal or part of either, with no allocation:

```cpp
std::string_view trim(std::string_view text);

trim("  hello  ");              // no std::string is created
trim(some_string);              // views the string's characters
text.substr(2, 5);              // a view of a view: still no allocation
text.remove_prefix(1);          // moves the start forward
```

The price is the word **view**: it does not own the characters. It must not outlive them.

```cpp
std::string_view name() {
  std::string full = first + " " + last;
  return full;                  // a view of a local string: dangling
}

std::string_view v = std::string("temporary");   // the temporary dies at the semicolon: dangling
```

Rules of thumb: use `string_view` for **parameters** you only read. **Return** one only when it views into an argument the caller owns (as `trim` does) or into something static. **Store** a `std::string`, not a view, in anything that lives longer than the call. And note that a view is not null-terminated: don't pass `view.data()` to a C function that expects a C string.

### interview
string_view is a non-owning pointer and length, so a function that only reads text takes it by value and accepts strings, literals and substrings without allocating. Because it doesn't own the characters, I never return or store a view of a local or a temporary string; for anything that outlives the call I store a std::string. It also isn't guaranteed to be null-terminated.

### task
`trim` and `first_word` take and return `std::string`, so every call allocates. Rewrite both with `std::string_view` (parameter and return type):

- `trim(text)`: the text without the spaces at its start and end;
- `first_word(text)`: the first run of non-space characters (empty when there is none).

The results are views into the text that was passed in. No allocation.

### hints
1. Change both parameter types and both return types to std::string_view. The logic can stay close to what it is.
2. A view has substr too, and it returns a view. remove_prefix and remove_suffix shorten a view in place.
3. first_word: trim first, then cut at the first space, if there is one.
