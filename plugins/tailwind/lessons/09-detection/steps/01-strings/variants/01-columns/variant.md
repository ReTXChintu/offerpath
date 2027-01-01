`component.js` returns the classes of a grid for a number of columns. The columns never appear, because Tailwind only scans `component.js`.

Rewrite `gridClass` so that Tailwind finds every class:

- `gridClass(2)`, `gridClass(3)` and `gridClass(4)` give that many columns;
- any other number gives **one** column;
- the gap stays 1rem.
