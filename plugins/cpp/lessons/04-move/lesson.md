---
id: move
title: Move semantics and copy elision
order: 4
minutes: 20
interviewWeight: 3
topics: [c++, move semantics, rvalue references, std::move, copy elision, rule of five]
---

## concept
Value semantics have a cost: copying a `std::vector` of a million elements allocates and copies a million elements. Often the source of the copy is about to die anyway: a temporary, a local being returned, a variable you won't touch again. Copying it and then destroying the original is wasted work.

A **move** transfers the internals instead. Moving a vector copies three pointers and leaves the source empty: no allocation, no element copies.

Two pieces make it work:

- An **rvalue reference** `T&&` binds to objects that are about to go away (temporaries, or anything you cast with `std::move`). A class can overload on it: `T(const T&)` copies, `T(T&&)` moves.
- **`std::move(x)` moves nothing.** It is a cast that says "you may treat `x` as about to go away". The move happens when a move constructor or move assignment receives it.

After a move, the source is in a **valid but unspecified** state: you may destroy it or assign to it, and nothing else.

## step predict-moves
title: "Predict: copy, move, or nothing"
kind: predict
answer: 0
minutes: 3

### concept
```cpp
#include <iostream>
#include <utility>

struct Tracer {
  Tracer() {}
  Tracer(const Tracer&) { std::cout << "copy "; }
  Tracer(Tracer&&) noexcept { std::cout << "move "; }
};

Tracer make() { return Tracer(); }

int main() {
  Tracer a = make();
  Tracer b = a;
  Tracer c = std::move(a);
}
```

### task
What does it print?

### choices
1. copy move
2. move copy move
3. copy copy
4. move move copy

### why
`Tracer a = make();` prints nothing: since C++17 a function that returns a temporary constructs it **directly in `a`** (guaranteed copy elision). There is no copy and no move to observe. `Tracer b = a;` copies, because `a` is a named variable that will be used again. `Tracer c = std::move(a);` moves, because `std::move` casts `a` to an rvalue. So: `copy move`. The lesson: never write `return std::move(local);`. Returning by value is already as cheap as it can be, and the `std::move` prevents the elision.

## step move-members
title: "The rule of five: move constructor and move assignment"
kind: code
lang: cpp
check: lib
minutes: 9

### concept
A move constructor **steals** the other object's resources and leaves it empty but destructible:

```cpp
Buffer(Buffer&& other) noexcept
    : size_(other.size_), data_(other.data_) {     // take the pointer
  other.size_ = 0;
  other.data_ = nullptr;                           // the source no longer owns it
}

Buffer& operator=(Buffer&& other) noexcept {
  if (this != &other) {
    delete[] data_;                                // release what we hold
    size_ = other.size_;
    data_ = other.data_;                           // take theirs
    other.size_ = 0;
    other.data_ = nullptr;
  }
  return *this;
}
```

Setting the source's pointer to `nullptr` is the whole point: its destructor will still run, and `delete[] nullptr` does nothing. Forget it, and both objects delete the same block.

**Mark move operations `noexcept`.** `std::vector` moves its elements when it grows only if their move constructor can't throw; otherwise it **copies** them, to keep its strong exception guarantee. A missing `noexcept` silently turns every reallocation into deep copies.

With the destructor, the two copy functions and the two move functions, the class follows **the rule of five**.

### interview
A move constructor takes over the source's resources and leaves it empty but destructible, typically by copying the pointer and nulling the source's. Move assignment also releases what the target held and guards against self-move. I mark both noexcept, because vector only moves elements during reallocation when the move constructor is noexcept; otherwise it falls back to copying. std::move itself is just a cast to an rvalue.

### task
`Buffer` has a destructor and copy functions (the rule of three). Add the **move constructor** and the **move assignment operator**, both `noexcept`:

- a move takes over the block, with no allocation;
- the moved-from buffer has size 0 and can be destroyed or assigned to;
- move assignment frees the block the target had.

### hints
1. The move constructor copies the size and the pointer from the other buffer, then sets the other buffer's size to zero and its pointer to null.
2. Move assignment first deletes the block this object holds, then does the same stealing. Guard against moving an object into itself.
3. Write noexcept after both parameter lists. Without it, a vector of buffers copies them every time it grows.

## step sink-parameters
title: "Use moves: sinks and returns"
kind: code
lang: cpp
check: lib
minutes: 8

### concept
You rarely write move constructors; you **use** them, in three everyday places.

**1. A "sink" parameter**: a function that keeps its argument takes it **by value** and moves it into place.

```cpp
void add(std::string message) {                 // the caller chooses: copy in, or move in
  messages_.push_back(std::move(message));      // then we move it on: no second copy
}

inbox.add(text);               // copies text (the caller keeps it)
inbox.add(std::move(text));    // moves: no copy at all
inbox.add("literal");          // builds the string once
```

Inside `add`, `message` is a named variable, so `push_back(message)` would **copy** it. A named rvalue reference or by-value parameter is an lvalue; you must say `std::move` to pass it on.

**2. Taking something out** of a container: move the element out before removing it.

```cpp
std::string last = std::move(messages_.back());
messages_.pop_back();
```

**3. Returning a local by value**: write `return local;`. The compiler elides the copy or moves automatically. Never `return std::move(local);`.

When **not** to move: from something you will read again, and from a `const` object (a "move" from const silently copies, because the move constructor can't take a const).

### interview
For a parameter the function will store, I take it by value and std::move it into the member: the caller decides whether to copy or move in, and there's no second copy. A named parameter is an lvalue even if its type is an rvalue reference, so it needs std::move to be moved on. I return locals by value without std::move so copy elision applies, and I don't use an object after moving from it except to assign or destroy it.

### task
`Inbox` works, but it copies every message on the way in and on the way out. Remove the copies:

- `add(std::string message)` keeps the message without copying it again;
- `take_last()` returns the newest message and removes it, without copying it;
- `take_all()` returns all messages and leaves the inbox empty, without copying them.

The checks count allocations, with messages too long for the small-string buffer.

### hints
1. Inside add, the parameter is a named variable, so pushing it copies it. Cast it with std::move when you push.
2. In take_last, the starter copies the last element into a local and then destroys the element. Move the element into the local instead.
3. In take_all, move the whole vector into the local and leave the member empty. Then return the local by name.
