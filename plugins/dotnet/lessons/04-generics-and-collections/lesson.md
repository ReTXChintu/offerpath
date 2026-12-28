---
id: generics-and-collections
title: Interfaces, generics and collections
order: 4
minutes: 12
interviewWeight: 3
topics: [c#, interfaces, generics, generic constraints, collections, list, dictionary, hashset, ienumerable, ireadonlylist]
---

## step generic-store
title: A generic store with a constraint
kind: code
lang: csharp
check: lib
minutes: 6

### concept
An **interface** is a contract, as in TypeScript, but C# interfaces exist at run time and a class must say `: IEntity` to implement one. **Generics** work like TypeScript's, with **constraints**:

```csharp
public interface IEntity { int Id { get; } }

public class Store<T> where T : class, IEntity   // T must be a class with an Id
{
    private readonly Dictionary<int, T> _items = new();
    public T? Find(int id) => _items.GetValueOrDefault(id);
}
```

Collections, by access pattern:

| Type | Use it for |
|---|---|
| `List<T>` | ordered items, add at the end, index access |
| `Dictionary<TKey, TValue>` | lookup by key in O(1) (`TryAdd`, `TryGetValue`, `GetValueOrDefault`, `Remove`) |
| `HashSet<T>` | unique items, fast "is it in?" (`Add` returns `false` for a duplicate) |
| `Queue<T>`, `Stack<T>` | first in first out, last in first out |

Return `IReadOnlyList<T>` or `IEnumerable<T>` from a class, so callers can't change its inside.

### interview
I program against interfaces so code depends on contracts, not concrete classes; that is what makes dependency injection and mocking work. Generics with constraints let me write one type-safe implementation, like a store for any entity with an Id. I pick collections by access pattern: List for ordered data, Dictionary for lookups by key, HashSet for uniqueness, and I return read-only interfaces so callers can't change my state.

### task
Finish `InMemoryStore<T>` (where `T` is a class that implements `IEntity`), keeping the items in a `Dictionary<int, T>`:

- `Add(item)` throws `InvalidOperationException` if an item with the same `Id` is already there;
- `Find(id)` returns the item or `null`;
- `All()` returns an `IReadOnlyList<T>` sorted by `Id`;
- `Remove(id)` returns `true` if it removed something;
- `Count`.

### hints
1. The dictionary already has methods for most of this: one that adds only when the key is new and tells you if it did, one that returns a default value for a missing key, and Remove, which returns a bool.
2. For All, take the dictionary's Values, order them by Id with LINQ's OrderBy, and turn them into a list.

## step dictionary-and-hashset
title: Counting with Dictionary, unique with HashSet
kind: code
lang: csharp
check: lib
minutes: 5

### concept
Counting things is a `Dictionary<string, int>`: read the current count (0 when missing) and add one. `counts[word] = counts.GetValueOrDefault(word) + 1;` works in one line.

A `HashSet<string>` can compare **without case** when you give it a comparer: `new HashSet<string>(StringComparer.OrdinalIgnoreCase)`. Its `Add` returns `false` when the item (in any case) is already there, which makes "keep the first of each" easy. Dictionaries take the same comparer.

`text.Split(new[] { ' ', ',' }, StringSplitOptions.RemoveEmptyEntries)` splits on several characters and drops empty parts.

### interview
To count occurrences I use a Dictionary from item to count, which is O(n) overall. For uniqueness I use a HashSet, and I pass StringComparer.OrdinalIgnoreCase when case shouldn't matter, instead of lower-casing every string. Ordinal comparison is also faster than culture-aware comparison for identifiers.

### task
1. `Text.WordCounts(text)` returns a `Dictionary<string, int>` of lower-case words and how often each appears. Split on spaces and the characters `, . ! ?`, and ignore empty parts.
2. `Text.Unique(items)` keeps the first of each item, comparing **without case**, in the original order: `["React", "react", "C#", "REACT", "c#"]` gives `["React", "C#"]`.

### hints
1. Lower-case the whole text once, split it on the five characters with the option that removes empty entries, then count each word in the dictionary.
2. For Unique, make a HashSet with the ordinal ignore-case comparer. Add each item to it, and put the item in the result list only when Add says it was new.
