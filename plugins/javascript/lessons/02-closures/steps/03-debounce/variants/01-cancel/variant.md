An autosave uses `debounce(fn, ms)`. Write it again, and give the returned function a **`cancel()`** method that drops the pending call (used when the user leaves the page without saving).

- calls `fn` once, `ms` after the last call, with the last arguments;
- `debounced.cancel()` stops a pending call from running; later calls work again.
