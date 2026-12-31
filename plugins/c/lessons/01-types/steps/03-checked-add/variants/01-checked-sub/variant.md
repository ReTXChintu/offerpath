The same idea for subtraction. Write `bool checked_sub(int a, int b, int *out)`:

- when `a - b` fits in an `int`, store the difference in `*out` and return `true`;
- when it would overflow (in either direction), return `false` and leave `*out` unchanged.

Subtracting a **negative** `b` can go past `INT_MAX`; subtracting a **positive** `b` can go below `INT_MIN`. Check before you subtract.
