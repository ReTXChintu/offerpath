# C++ interview questions

Short model answers. Say them in your own words. Each one is something you practised in the lessons. The last group are scenario questions: a symptom, and what you would check.

## The language

### 1. What is the difference between a pointer and a reference?
A reference is an alias for an existing object: it must be bound when it is created, can't be null and can't be made to refer to something else. A pointer is a variable holding an address: it can be null, can be reassigned and supports arithmetic. I use a reference when there is always an object, typically a const reference for a read-only parameter, and a pointer when "no object" is a valid state or the target changes.

### 2. What does const mean on a parameter, a member function and a pointer?
A const reference or pointer-to-const parameter promises the function won't modify the argument, and lets callers pass const objects and temporaries. A const member function promises not to modify the object, and is the only kind callable on a const object. For pointers, `const T*` protects the pointed-to object and `T* const` protects the pointer itself. Const-correct code marks everything that doesn't mutate as const, so mistakes become compile errors.

### 3. What is RAII?
Resource acquisition is initialisation: a resource is owned by an object whose constructor acquires it and whose destructor releases it. Because destructors run deterministically when the object goes out of scope, on normal exit, early return or an exception, the resource can't leak. It covers memory (`vector`, `unique_ptr`), files, locks (`lock_guard`) and "undo" actions. It is why C++ needs no `finally`.

### 4. Explain the rule of three, five and zero.
If a class defines a destructor, copy constructor or copy assignment, it probably manages a resource and needs all three: the rule of three. With move semantics it should also define the move constructor and move assignment: five. The rule of zero says most classes should define none of them, by holding members that manage themselves, such as `string`, `vector` and `unique_ptr`, so the compiler-generated versions are correct.

### 5. What is the difference between a copy and a move? What does std::move do?
A copy duplicates the source's resources and leaves it unchanged. A move transfers them, for a vector just three pointers, and leaves the source valid but unspecified, usually empty. `std::move` moves nothing: it is a cast to an rvalue reference that allows the move constructor or move assignment to be selected. After moving from an object I only assign to it or destroy it.

### 6. Why should move constructors be noexcept?
`std::vector` must keep its strong exception guarantee when it grows. It moves its elements to the new block only if their move constructor is `noexcept`; otherwise it copies them, so a throw part-way can't lose data. A move constructor without `noexcept` silently turns every reallocation into deep copies.

### 7. What is copy elision? Should I write return std::move(x)?
Copy elision lets the compiler construct a returned object directly in the caller's storage. Since C++17 it is guaranteed when returning a temporary, and in practice also happens for a named local (NRVO); if not elided, a local is moved automatically. So `return x;` is right. `return std::move(x);` prevents elision and is never better.

### 8. unique_ptr, shared_ptr and weak_ptr: when do you use each?
`unique_ptr` is exclusive ownership with no overhead; it is my default, returned from factories and moved to transfer ownership. `shared_ptr` is shared ownership through an atomic reference count, for objects with several owners of unrelated lifetimes. `weak_ptr` observes a shared object without owning it; `lock()` gives a `shared_ptr` or an empty one, and it breaks reference cycles. Raw pointers and references mean "not an owner".

### 9. How do virtual functions work? What do they cost?
A class with virtual functions has a vtable, an array of function pointers, and each object holds a hidden pointer to its class's vtable. A virtual call loads the function address from that table, so the function of the object's dynamic type runs. The cost is one pointer per object and an indirect call that usually can't be inlined. Non-virtual calls are resolved at compile time from the static type.

### 10. Why does a base class need a virtual destructor?
When an object is deleted through a pointer to its base, a non-virtual destructor runs only the base part: the derived members are never destroyed, so their resources leak, and formally it is undefined behaviour. Any class meant to be deleted polymorphically declares `virtual ~Base() = default;`. I also mark overrides with `override`, so a signature mismatch is a compile error.

### 11. What is object slicing?
Copying a derived object into a base-typed variable or by-value parameter copies only the base subobject, so the derived data and overrides are lost. It compiles silently. Polymorphic objects are passed by reference or pointer and stored as `unique_ptr<Base>`. Making the base abstract or non-copyable turns slicing into a compile error.

### 12. How do templates differ from generics in Java or TypeScript?
A template is instantiated at compile time for each set of type arguments, producing separate, fully optimised code with no boxing or type erasure. It is duck typed: operations on `T` are checked at instantiation, which is why errors can be long, and why C++20 concepts exist to state requirements in the signature. The cost is compile time, code size, and that template definitions must be visible in headers.

### 13. vector, list, map and unordered_map: how do you choose?
`vector` by default: contiguous, cache friendly, O(1) index, amortised O(1) append. `unordered_map` for key lookup at O(1) on average. `map` when I need sorted keys or range queries, at O(log n). `list` only when I need stable iterators and O(1) splicing or erasure at known positions, as in an LRU cache. For small sizes a sorted vector often beats a map.

### 14. What is iterator invalidation?
An operation on a container can make existing iterators, pointers and references invalid. For a vector, any insertion that reallocates invalidates all of them, and an erase invalidates everything from that point on. Node-based containers (`list`, `map`, `set`) only invalidate the erased element. An `unordered_map` rehash invalidates iterators but not references. Using an invalid iterator is undefined behaviour, so I don't hold iterators across mutations and I use the iterator `erase` returns.

### 15. How do lambda captures work, and what goes wrong?
A lambda captures only what is listed in the brackets, by copy (`[x]`) or by reference (`[&x]`). A reference capture dangles if the lambda outlives the variable, so lambdas that are stored, returned or run on another thread capture by value, with `mutable` to modify the copy or an init-capture to move something in. Capturing `this` has the same lifetime problem as a reference.

### 16. What are the exception safety guarantees?
Basic: if an exception is thrown, nothing leaks and all objects stay valid. Strong: the operation either completes or has no effect. Nothrow: it never throws. RAII gives the basic guarantee. For the strong one I do the work that can throw on a copy and commit with a non-throwing swap, or undo completed steps and rethrow. Destructors, swaps and moves should be nothrow.

### 17. When do you use optional, variant and string_view?
`optional<T>` for a result that may be absent, instead of a magic value or an out-parameter. `variant` for a value that is one of a closed set of types, visited exhaustively with `std::visit`, instead of a hand-written tagged union or a small class hierarchy. `string_view` for read-only string parameters: no allocation for literals or substrings; but it doesn't own its characters, so I never return or store a view of a temporary.

### 18. What is a data race, and how do you prevent one?
Two threads accessing the same memory concurrently, at least one writing, with no synchronisation: undefined behaviour. I prevent it by not sharing mutable state where possible, by holding a mutex through a `lock_guard` or `scoped_lock`, or by using `std::atomic` for single variables. Atomics make single operations safe, not check-then-act sequences. To avoid deadlock I take locks in a fixed order or together with `scoped_lock`.

## What would you check?

### 19. A service crashes now and then with a segmentation fault in code that looks correct. What do you check?
Intermittent crashes far from the cause usually mean memory was corrupted earlier or an object was used after its lifetime. I'd look for a reference, iterator or `string_view` kept across a container mutation or past its owner's scope, a lambda capturing by reference that runs later, a raw pointer whose owner was destroyed, and unsynchronised access from two threads. I'd reproduce it under AddressSanitizer, which reports the bad access with the allocation and free stacks, and ThreadSanitizer if threads are involved.

### 20. Memory use of a long-running C++ service keeps growing. The code uses shared_ptr everywhere. What do you suspect?
A reference cycle: two objects holding `shared_ptr`s to each other, directly or through a callback that captured a `shared_ptr` to its owner, never reach a count of zero. I'd also check caches and maps that only grow, and objects kept alive by a `shared_ptr` held in a long-lived container. I'd confirm with a heap profiler or LeakSanitizer, then break the cycle by making the back-reference a `weak_ptr` and by deciding on a single owner.

### 21. After a refactor, a hot loop got ten times slower with no change in logic. What do you look for?
Accidental copies. A parameter changed from const reference to by value, a range-for written `for (auto x : container)` instead of `const auto&`, a returned member that used to be a reference, a move constructor that lost its `noexcept` so vector growth copies, or a class that gained a destructor and so lost its implicit move operations. I'd profile to find the hot spot, look for allocations there, and check the special member functions of the types involved.

### 22. A function works in tests but returns garbage text in production. It returns a string_view. Why?
The view points at characters that no longer exist: a local `std::string`, a temporary created in the return expression, or a string that was later modified or reallocated. In tests the memory may still hold the old bytes, so it appears to work. A function may only return a view into storage that outlives the call, such as its argument or static data; otherwise it returns a `std::string`. AddressSanitizer catches it as a use after free or use after scope.

### 23. Deleting objects through a base-class pointer leaks memory, but only for some derived types. Why?
The base class has no virtual destructor, so `delete base_ptr` runs only the base destructor. Derived types with trivial members appear fine; those holding strings, vectors or other owners leak them. The fix is a virtual destructor in the base, and owning such objects through `unique_ptr<Base>`. Compilers warn about deleting a polymorphic type with a non-virtual destructor; I would turn that warning into an error.
