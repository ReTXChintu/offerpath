---
id: references
title: "Values, references and const"
order: 1
minutes: 20
interviewWeight: 3
topics: [c++, references, pointers, const correctness, value semantics]
---

## concept
You write TypeScript, where a variable holding an object holds a *reference* to it: `const b = a` gives the same object two names. C++ is the other way round. A variable **is** the object. `auto b = a;` makes a **copy**, a function parameter is a copy, and a struct inside a struct is stored inside it, not pointed to.

Sharing is what you ask for explicitly, with a **reference** (`T&`) or a pointer (`T*`). Most of what makes C++ different from the languages you know follows from this one choice: copies, moves, destructors, `const`, and who owns what.

This plugin compiles your C++ (C++20) with **clang** and runs it inside Offerpath, in a WebAssembly sandbox on your own computer. The checks run with safety nets that normal C++ does not have: an index outside a `vector`, a leak, a double delete and undefined behaviour are caught and explained.

## step tour
title: "C++ for a TypeScript developer"
kind: read
minutes: 5

### concept
```cpp
#include <iostream>
#include <string>
#include <vector>

struct User {                       // like a class with everything public
  std::string name;
  int age = 0;
};

int main() {
  std::vector<User> users;          // a growable array of User objects, stored in place
  users.push_back({"Asha", 31});

  User copy = users[0];             // a COPY: a second, independent User
  copy.age = 32;                    // users[0].age is still 31

  User& alias = users[0];           // a reference: another name for the same object
  alias.age = 32;                   // users[0].age is 32 now

  for (const User& u : users)       // no copy per element, and read-only
    std::cout << u.name << " is " << u.age << "\n";
}
```

What is different from TypeScript:

- **Values, not references.** Assignment and passing copy the object, unless the type says `&`.
- **No garbage collector.** An object is destroyed when its variable goes out of scope, at the closing brace, at a moment you can point to. Its **destructor** runs then. That is the basis of RAII, the next lesson.
- **Types are checked at compile time, and code is compiled ahead of time.** A template is checked when it is used with a concrete type.
- **`std::`** is the standard library's namespace: `std::string`, `std::vector<T>`, `std::map<K, V>`.
- **References vs pointers.** A reference must be bound when it is created, can't be null and can't be re-pointed. A pointer can be null and can change. Use a reference when there is always an object; a pointer when "none" is a possible answer.
- **Headers.** `#include <vector>` pastes declarations in; there is no `import`. (C++20 modules exist but are still rare.)

### interview
The biggest difference from JavaScript or TypeScript is value semantics: a C++ variable is the object itself, so assignment and argument passing copy unless I use a reference or a pointer. Objects are destroyed deterministically at the end of their scope, which is what RAII builds on. A reference is an alias that can't be null or reseated; a pointer can be null and can be reassigned.

## step predict-copy
title: "Predict: a copy or an alias"
kind: predict
answer: 2
minutes: 2

### concept
```cpp
#include <iostream>
#include <vector>

int main() {
  std::vector<int> a{1, 2, 3};
  auto b = a;
  auto& c = a;
  b.push_back(4);
  c.push_back(5);
  std::cout << a.size() << " " << b.size() << "\n";
}
```

### task
What does it print?

### choices
1. 5 5
2. 3 4
3. 4 4
4. 4 5

### why
`auto b = a;` copies the whole vector: `b` is a separate vector, and pushing 4 into it leaves `a` alone. `auto& c = a;` makes `c` another name for `a`, so pushing 5 through `c` changes `a`. So `a` has 1, 2, 3, 5 (size 4) and `b` has 1, 2, 3, 4 (size 4). Note that plain `auto` never deduces a reference: you must write `auto&`.

## step pass-by-reference
title: Pass by reference, and by const reference
kind: code
lang: cpp
check: lib
minutes: 6

### concept
Three ways to take a parameter, and when to use each:

```cpp
void f(std::vector<int> v);          // by value: the function gets its own copy
void g(std::vector<int>& v);         // by reference: the function changes the caller's object
void h(const std::vector<int>& v);   // by const reference: no copy, and no changes
```

- **By value** for small, cheap types (`int`, `double`, pointers, `std::string_view`), and when the function needs its own copy anyway.
- **By const reference** for anything bigger that the function only reads. This is the default for strings, vectors and your own classes.
- **By non-const reference** when the function's job is to modify the caller's object.

Copying a vector of a million elements allocates and copies a million elements. A reference is the size of a pointer.

The same choice exists for **return values**. Returning by value is right for a new object. Returning a `const T&` is right when the object already lives somewhere that outlives the call, for example an element of the vector you were given. Never return a reference to a local variable: it is destroyed when the function returns.

### interview
I pass small types by value, read-only objects by const reference, and use a non-const reference when the function must modify the caller's object. Passing a container by value copies all of it. I return by value for new objects, and by const reference only when the referred object outlives the call, never a reference to a local.

### task
The three functions take their arguments by value, so they copy, and one of them changes only its copy. Fix the signatures:

- `add_bonus` must add `bonus` to every score **of the caller's vector**.
- `total` only reads: it must not copy the vector.
- `longest` only reads, and returns the longest name **itself** (a `const std::string&` to the element in the vector, the first one when several are equally long), not a copy. For an empty vector it returns a reference to an empty string that lives long enough.

### hints
1. add_bonus changes a copy that is thrown away when it returns. Its parameter needs an ampersand.
2. total and longest only read. Take the vectors by const reference, so nothing is copied.
3. For longest, remember which element is the longest by reference or by index, and return that element. For the empty case, a static const string inside the function lives for the whole program.

## step const-members
title: const member functions
kind: code
lang: cpp
check: lib
minutes: 7

### concept
`const` after a member function's parameter list promises that the function **does not modify the object**:

```cpp
class Account {
 public:
  long balance() const { return balance_; }   // callable on a const Account
  void deposit(long cents) { balance_ += cents; }   // not callable on a const Account
 private:
  long balance_ = 0;
};

void print(const Account& a) {
  a.balance();      // fine
  a.deposit(5);     // error: deposit is not const
}
```

Because objects are passed around as `const T&` everywhere, a getter that is not marked `const` can't be called in most places. So the rule is: **every member function that doesn't change the object is const.** This is called *const-correctness*.

A getter for a member that is expensive to copy returns a `const` reference to it, so that reading does not copy:

```cpp
const std::string& name() const { return name_; }
```

`const_cast` removes `const`. Using it to call a non-const function on a const object is a sign that the function should have been const; writing through it to an object that really is const is undefined behaviour.

### interview
A const member function promises not to modify the object, and only const member functions can be called through a const reference or on a const object. So I mark every non-mutating member const, and getters of non-trivial members return const references to avoid copies. If I need const_cast to call something, the signature is wrong.

### task
`Thermostat`'s read-only functions are not marked `const`, so `warmest_target` had to cast `const` away to call them. Make the class const-correct:

- `room()`, `target()` and `is_heating()` are callable on a `const Thermostat`;
- `room()` returns the name without copying it;
- `set_target()` stays non-const;
- `warmest_target` no longer needs `const_cast`.

### hints
1. Which member functions change the object? Only one. Every other one gets the word const after its parameter list.
2. room returns a std::string by value, which copies it on every call. Return a const reference to the member.
3. Once the getters are const, warmest_target can call them on its const references directly. Delete the cast.
