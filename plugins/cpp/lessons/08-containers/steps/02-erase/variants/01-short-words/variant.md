The same idea with strings. Fix both functions:

- `drop_short(words, min_length)` removes every word shorter than `min_length`, keeping the order of the rest.
- `remove_number(numbers, value)` removes every occurrence of `value`.

The starter's first function skips elements after an erase; the second calls `std::remove` and never erases.
