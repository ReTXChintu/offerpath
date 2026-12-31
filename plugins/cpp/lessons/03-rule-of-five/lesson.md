---
id: rule-of-five
title: "The rule of zero, three and five"
order: 3
minutes: 18
interviewWeight: 3
topics: [c++, rule of three, rule of five, rule of zero, copy constructor, copy assignment, destructor]
---

## concept
Every class has **special member functions** that the compiler writes for you when you don't:

| Function | Runs when | The compiler's version |
|---|---|---|
| Destructor `~T()` | the object dies | destroys each member |
| Copy constructor `T(const T&)` | `T b = a;`, passing or returning by value | copies each member |
| Copy assignment `T& operator=(const T&)` | `b = a;` for an existing `b` | assigns each member |
| Move constructor `T(T&&)` | `T b = std::move(a);` | moves each member |
| Move assignment `T& operator=(T&&)` | `b = std::move(a);` | moves each member |

"Each member" is the catch. For a member that is a **raw pointer to memory the object owns**, copying the member copies the *address*. Two objects then own one block, and both destructors free it.

## step rule-of-three
title: "The rule of three: a deep copy"
kind: code
lang: cpp
check: lib
minutes: 9

### concept
**The rule of three**: if a class needs a custom destructor, a custom copy constructor **or** a custom copy assignment, it almost certainly needs **all three**. The destructor is the giveaway: it means the class owns something the compiler doesn't know how to copy.

```cpp
class Buffer {
 public:
  explicit Buffer(std::size_t size) : size_(size), data_(new char[size]()) {}
  ~Buffer() { delete[] data_; }

  Buffer(const Buffer& other)                       // copy constructor: a new block, same bytes
      : size_(other.size_), data_(new char[other.size_]) {
    std::copy(other.data_, other.data_ + size_, data_);
  }

  Buffer& operator=(const Buffer& other) {          // copy assignment
    if (this != &other) {                           // b = b must not destroy b
      char* fresh = new char[other.size_];          // allocate first: if this throws, *this is untouched
      std::copy(other.data_, other.data_ + other.size_, fresh);
      delete[] data_;                               // then release the old block
      data_ = fresh;
      size_ = other.size_;
    }
    return *this;
  }
 private:
  std::size_t size_;
  char* data_;
};
```

The assignment operator has three jobs the constructor doesn't: guard against **self-assignment**, **release what the object already holds**, and return `*this` so that `a = b = c` works.

Without the two copy functions, `Buffer b = a;` copies the pointer. When `a` and `b` go out of scope, the same block is deleted twice: a **double free**. In this lab the checked heap reports it; in a real program it corrupts the heap and crashes somewhere else.

### interview
The rule of three says that a class which defines a destructor, a copy constructor or a copy assignment operator needs all three, because it owns a resource and the default member-wise copy would share it, leading to a double free. The copy constructor makes a deep copy. The assignment operator also handles self-assignment, releases the old resource, and allocates before releasing so a failed allocation leaves the object intact.

### task
`Buffer` owns a block of chars and has a destructor, but no copy functions. Copying one ends in a double free.

Add the **copy constructor** and the **copy assignment operator** so that a copy has its own block with the same bytes. Assignment must free the block the object had before, and `b = b` must be harmless.

### hints
1. The copy constructor allocates a new array of the other buffer's size and copies its bytes into it.
2. The assignment operator does the same, but the object already owns a block: that one must be deleted, or it leaks. Allocate the new block before deleting the old one.
3. When both sides of an assignment are the same object, do nothing. Compare the address of the other object with this. Return the object itself by reference at the end.

## step rule-of-zero
title: "The rule of zero: let members own things"
kind: code
lang: cpp
check: lib
minutes: 9

### concept
Writing the copy functions by hand is error-prone, and you have to do it for every class. The better answer is to **not own raw resources at all**:

**The rule of zero**: give a class members that manage themselves (`std::string`, `std::vector`, `std::unique_ptr`), and write **none** of the five special member functions. The compiler's versions then do the right thing, because each member knows how to copy, move and destroy itself.

```cpp
class Document {
 public:
  Document(std::string title, std::vector<int> pages)
      : title_(std::move(title)), pages_(std::move(pages)) {}
  // no destructor, no copy or move functions: the members do it all
 private:
  std::string title_;
  std::vector<int> pages_;
};
```

This version is shorter, can't leak, copies deeply, and also **moves** cheaply for free (next lesson).

**The rule of five** is the rule of three plus the two move functions: a class that manages a resource by hand should declare all five. In practice, that is a small number of low-level classes (a smart pointer, a container, a file handle). Everything else follows the rule of zero and is built from those.

One trap: declaring any one of them changes what the compiler generates. A class with a user-declared destructor or copy function gets **no** implicit move functions, so "moves" silently become copies.

### interview
I aim for the rule of zero: members are types that manage themselves, like string, vector and unique_ptr, so I declare none of the special members and the compiler-generated ones are correct, including cheap moves. Only a class that directly owns a raw resource follows the rule of five and defines the destructor, both copy operations and both move operations. Declaring a destructor suppresses the implicit moves, which is a quiet performance bug.

### task
`Document` manages a title and an array of page numbers by hand, with a destructor and two copy functions (and a leak in the assignment).

Rewrite it by the rule of zero: store the title in a `std::string` and the pages in a `std::vector<int>`, and delete **all** hand-written special member functions. No `new`, no `delete`. The public interface stays the same: the constructor, `title()`, `page_count()`, `page(i)` and `add_page(n)`.

### hints
1. Replace the char pointer with a std::string and the int pointer plus its count with a std::vector of int.
2. With those two members, the destructor, the copy constructor and the copy assignment have nothing left to do. Remove all three.
3. title returns the string by const reference, page_count is the vector's size, page reads an element, add_page appends one.
