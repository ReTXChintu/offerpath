Now the bounded version of `strcat`. Write `size_t append_text(char *dst, size_t cap, const char *src)`:

- `dst` already holds a terminated string, in a buffer of `cap` bytes;
- append as much of `src` as fits, so that the result uses at most `cap` bytes, terminator included, and is always terminated;
- return the length the full result **would** have: the length of `dst` before the call plus the length of `src`. A result `>= cap` tells the caller the text was cut.

The starter uses `strncat` with the wrong count.
