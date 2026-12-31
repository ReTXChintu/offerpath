---
id: classes
title: "Virtual functions, destructors and slicing"
order: 6
minutes: 20
interviewWeight: 3
topics: [c++, classes, inheritance, virtual functions, virtual destructor, object slicing, polymorphism, override]
---

## concept
In TypeScript every method is looked up on the object at run time. In C++ a member function call is resolved **at compile time from the static type** of the expression, unless the function is declared **`virtual`**. Only a virtual function is looked up through the object's real type at run time ("dynamic dispatch").

```cpp
struct Animal {
  virtual ~Animal() = default;
  virtual std::string sound() const { return "..."; }   // can be overridden
  std::string kind() const { return "animal"; }         // can't: not virtual
};

struct Dog : Animal {
  std::string sound() const override { return "Woof"; } // override: checked by the compiler
};
```

How it works: an object of a class with virtual functions carries a hidden pointer (the **vptr**) to a table of function addresses for its real class (the **vtable**). A virtual call reads the table. The cost is one extra pointer per object and one indirect call.

Polymorphism only works through a **pointer or a reference**. A variable of type `Animal` is always exactly an `Animal`.

## step predict-virtual
title: "Predict: virtual or not"
kind: predict
answer: 1
minutes: 3

### concept
```cpp
#include <iostream>

struct Base {
  virtual ~Base() = default;
  void hello() const { std::cout << "base "; }
  virtual void bye() const { std::cout << "base "; }
};

struct Derived : Base {
  void hello() const { std::cout << "derived "; }
  void bye() const override { std::cout << "derived "; }
};

int main() {
  Derived d;
  Base& b = d;
  b.hello();
  b.bye();
}
```

### task
What does it print?

### choices
1. base base
2. base derived
3. derived derived
4. derived base

### why
`b` has the static type `Base&`. `hello` is not virtual, so the call is decided at compile time from that type: `Base::hello`, which prints `base`. `Derived::hello` does not override it; it only **hides** it. `bye` is virtual, so the call goes through the object's real type, `Derived`: it prints `derived`. So: `base derived`.

## step virtual-destructor
title: "A virtual destructor, and override"
kind: code
lang: cpp
check: lib
minutes: 8

### concept
Two rules for a class that is meant to be a base:

**1. Give it a virtual destructor.** Polymorphic objects are usually deleted through a pointer to the base (`std::unique_ptr<Shape>`). If `~Shape()` is not virtual, `delete base_pointer` runs **only the base's destructor**: the derived part is never destroyed, and its members (a string, a vector) leak. Formally it is undefined behaviour.

```cpp
struct Shape {
  virtual ~Shape() = default;      // now deleting through Shape* destroys the whole object
};
```

**2. Write `override` on every overriding function.** To override, the signature must match exactly, `const` included. A near miss does not override; it declares a new, unrelated function, and the base version keeps being called:

```cpp
struct Shape { virtual double area() const { return 0; } };
struct Square : Shape {
  double area() { return side * side; }            // not const: does NOT override
  double area() const override { ... }             // override makes a mismatch a compile error
};
```

`final` on a class or a virtual function forbids further deriving or overriding. A function with `= 0` is **pure virtual**: the class is abstract and can't be instantiated.

### interview
A base class that is deleted through a base pointer needs a virtual destructor, otherwise only the base part is destroyed and the derived members leak; it's undefined behaviour. I mark every overriding function with override so a signature mismatch, like a missing const, is a compile error instead of a silently separate function. Virtual calls go through the vtable via a per-object vptr.

### task
`Rectangle` derives from `Shape`, and is used through `std::unique_ptr<Shape>`. Two bugs:

- Deleting a rectangle through a `Shape` pointer leaks its label.
- `shape->area()` returns 0 for a rectangle.

Fix both, and mark `Rectangle`'s two virtual functions with `override`.

### hints
1. Which destructor runs when a unique_ptr of Shape deletes a Rectangle? Make the base class's destructor virtual.
2. Compare the two area functions character by character. One has a const the other lacks, so the second is a different function.
3. Add override after the parameter list (and the const) of both of Rectangle's functions. The compiler then proves that they match the base.

## step slicing
title: Object slicing
kind: code
lang: cpp
check: lib
minutes: 7

### concept
Assign or pass a derived object **by value** as its base type, and C++ copies only the base part. The derived part, including its overrides, is **sliced** off:

```cpp
std::string describe(Animal a) {           // a is a new Animal, copied from the Dog's base part
  return a.sound();                        // "..." : Animal::sound, the Dog is gone
}

Dog rex;
describe(rex);                             // compiles without a warning
```

The same happens in containers: `std::vector<Animal>` stores `Animal` objects, so pushing a `Dog` stores a sliced copy.

The fixes follow the rule "polymorphism needs a pointer or a reference":

- pass by **`const Animal&`**;
- store **`std::vector<std::unique_ptr<Animal>>`**.

To make slicing impossible, base classes are often made non-copyable (deleted copy operations), or abstract (a pure virtual function means no `Animal` object can exist, so nothing can be sliced into one).

### interview
Slicing happens when a derived object is copied into a base-typed variable or parameter by value: only the base subobject is copied, so the overrides are lost. I pass polymorphic objects by reference and store them as unique_ptr to the base. Making the base abstract or non-copyable turns accidental slicing into a compile error.

### task
Every animal in the zoo says `...`, because the code slices them twice:

- `describe` takes its animal by value;
- `make_zoo` returns a `std::vector<Animal>`.

Fix it: `describe` takes a `const Animal&`, `make_zoo` returns `std::vector<std::unique_ptr<Animal>>`, and `chorus` joins the descriptions of that vector with `, `.

### hints
1. A parameter of type Animal is always exactly an Animal. Take it by const reference and the object keeps its real type.
2. A vector of Animal stores Animal objects. Store unique_ptr of Animal, created with std::make_unique for Dog and for Cat.
3. In chorus, each element is now a pointer: dereference it when you pass it to describe.
