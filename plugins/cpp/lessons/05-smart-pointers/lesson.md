---
id: smart-pointers
title: "Smart pointers: unique_ptr, shared_ptr, weak_ptr"
order: 5
minutes: 20
interviewWeight: 3
topics: [c++, smart pointers, unique_ptr, shared_ptr, weak_ptr, ownership, memory management]
---

## concept
Modern C++ almost never writes `new` and `delete`. Heap objects are owned by **smart pointers**: small RAII classes whose destructor deletes the object. The type of the pointer says who owns it.

| Type | Meaning | Cost |
|---|---|---|
| `std::unique_ptr<T>` | exactly **one** owner; can be moved, not copied | none: the size of a raw pointer |
| `std::shared_ptr<T>` | **shared** ownership; the object dies with its last owner | a reference count (atomic), a control block |
| `std::weak_ptr<T>` | a **non-owning** observer of a `shared_ptr`'s object | must be `lock()`ed to use |
| `T*`, `T&` | **no** ownership: "I'm just looking" | none |

Create them with `std::make_unique<T>(args)` and `std::make_shared<T>(args)`. Default to `unique_ptr`; reach for `shared_ptr` only when there really are several owners with unrelated lifetimes.

## step unique-ptr
title: "unique_ptr: one owner"
kind: code
lang: cpp
check: lib
minutes: 8

### concept
A function that returns `new Thing` gives the caller a raw pointer and an unwritten rule: "you must delete this". A `unique_ptr` puts the rule in the type:

```cpp
std::unique_ptr<Shape> make_shape(const std::string& kind);   // the caller owns the result

auto shape = make_shape("circle");     // deleted automatically when shape goes out of scope
if (!shape) { /* nullptr: unknown kind */ }
shape->area();                         // used like a pointer
```

A `unique_ptr` **can't be copied** (who would own the object?). Ownership is **moved**:

```cpp
scene.add(std::move(shape));           // the scene owns it now; shape is nullptr
```

A function that takes ownership takes the `unique_ptr` **by value**. A function that only uses the object takes a `const Shape&` or a `Shape*`; it does not care how the object is owned.

Containers of polymorphic objects are `std::vector<std::unique_ptr<Base>>`: the vector owns the objects, and destroying the vector deletes them all, with no destructor of your own (the rule of zero).

### interview
unique_ptr expresses exclusive ownership: it deletes the object in its destructor, can't be copied, and ownership is transferred with std::move. Factories return it, sinks take it by value, and code that only uses the object takes a reference or raw pointer. It has no overhead over a raw pointer. I create it with make_unique and never write delete.

### task
`make_shape` returns a raw `new`, and `Scene` stores raw pointers that nobody deletes: every shape leaks.

Convert both to `std::unique_ptr`:

- `make_shape(kind, a, b)` returns `std::unique_ptr<Shape>`: a `Circle` of radius `a` for `"circle"`, a `Rect` of `a` by `b` for `"rect"`, and `nullptr` for anything else;
- `Scene::add` takes ownership of a `std::unique_ptr<Shape>` (and ignores `nullptr`);
- no `new`, no `delete`.

### hints
1. Change make_shape's return type to a unique_ptr of Shape and build the objects with std::make_unique. For an unknown kind, return nullptr.
2. The scene's vector holds unique_ptr of Shape. add takes one by value and moves it into the vector.
3. With the vector owning the shapes, the scene needs no destructor: the vector deletes them.

## step predict-use-count
title: "Predict: a shared_ptr's count"
kind: predict
answer: 1
minutes: 3

### concept
A `shared_ptr` keeps a **reference count** in a control block next to the object. Copying the pointer adds one, destroying a copy subtracts one, and the object is deleted when the count reaches zero. A `weak_ptr` watches without counting.

```cpp
#include <iostream>
#include <memory>

int main() {
  auto a = std::make_shared<int>(1);
  auto b = a;
  {
    auto c = a;
  }
  std::weak_ptr<int> w = a;
  std::cout << a.use_count() << "\n";
}
```

### task
What does it print?

### choices
1. 1
2. 2
3. 3
4. 4

### why
`a` and `b` are two owners: the count is 2. `c` made it 3, but `c` was destroyed at the end of its block, back to 2. The `weak_ptr` does not own the object, so it is not counted. Answer: 2. In a real program you should rarely look at `use_count()`; it is for understanding and debugging.

## step weak-ptr
title: "Break a cycle with weak_ptr"
kind: code
lang: cpp
check: lib
minutes: 9

### concept
Reference counting has one blind spot: a **cycle**. If a parent holds a `shared_ptr` to its child and the child holds a `shared_ptr` back to its parent, each keeps the other's count above zero forever. When the rest of the program lets go, both stay allocated: a leak that no destructor will ever fix.

```cpp
struct Folder {
  std::shared_ptr<Folder> parent;                  // owns the parent...
  std::vector<std::shared_ptr<Folder>> children;   // ...which owns this folder: a cycle
};
```

Break the cycle by deciding **who owns whom**. A folder owns its children. A child does not own its parent; it only needs to find it. That is a **`std::weak_ptr`**:

```cpp
std::weak_ptr<Folder> parent;

if (std::shared_ptr<Folder> p = folder.parent.lock()) {
  // the parent is still alive, and p keeps it alive while we use it
} else {
  // the parent is gone
}
```

A `weak_ptr` can't be dereferenced. `lock()` gives a `shared_ptr` that is empty when the object has been destroyed, so a `weak_ptr` is also the safe way to hold "something that may disappear" (a cache entry, an observer).

A garbage collector finds cycles for you. Reference counting does not: in C++ (and in Swift, and with Python's reference counts) the design has to avoid them.

### interview
shared_ptr is reference counted, so two objects that hold shared_ptrs to each other never reach zero and leak. I break the cycle by making the back-pointer a weak_ptr: the parent owns the children, the child only observes the parent. To use a weak_ptr I call lock, which returns a shared_ptr that is empty if the object is gone, so it's also safe against dangling.

### task
A folder tree: each `Folder` has a name, children, and a pointer to its parent. With the starter, a tree is never freed.

- Change `parent` so that it does not own the parent folder.
- Fix `path_of`: it returns the path from the root, such as `root/docs/cv`, by following the parents. A folder whose parent no longer exists is treated as a root.

`add_child` creates a child, links it both ways and returns it.

### hints
1. The parent member is the back-pointer of the cycle. Make it a weak_ptr of Folder.
2. A weak_ptr can't be followed directly. Call lock on it to get a shared_ptr, which is empty when the parent is gone.
3. path_of: when the lock gives a parent, the path is the parent's path, a slash, and this folder's name. Otherwise it is just the name.
