---
id: bits
title: Bit manipulation
order: 7
minutes: 14
interviewWeight: 2
topics: [c, bit manipulation, bitwise operators, bit flags, endianness]
---

## concept
An integer is a row of bits, and C lets you work on them directly. Six operators:

| Operator | Meaning | Example (8 bits) |
|---|---|---|
| `a & b` | AND: 1 where both are 1 | `1100 & 1010` is `1000` |
| `a \| b` | OR: 1 where either is 1 | `1100 \| 1010` is `1110` |
| `a ^ b` | XOR: 1 where they differ | `1100 ^ 1010` is `0110` |
| `~a` | NOT: flip every bit | `~00001111` is `11110000` |
| `a << n` | shift left by n (multiply by 2ⁿ) | `0001 << 2` is `0100` |
| `a >> n` | shift right by n (divide by 2ⁿ) | `1000 >> 3` is `0001` |

JavaScript has the same operators, but it converts to a signed 32-bit int first. In C the type you shift decides everything, so **use unsigned types for bit work**.

## step bit-flags
title: "Set, clear, toggle and test a bit"
kind: code
lang: c
check: lib
minutes: 6

### concept
A **mask** with only bit `n` set is `1u << n`. Four idioms cover almost all flag code:

```c
x |= mask;        // set the bit
x &= ~mask;       // clear it
x ^= mask;        // toggle it
if (x & mask)     // test it
```

Flags pack many booleans into one integer. File permissions, CPU registers and feature switches work this way:

```c
enum { PERM_READ = 1u << 0, PERM_WRITE = 1u << 1, PERM_EXEC = 1u << 2 };
unsigned perms = PERM_READ | PERM_WRITE;
```

The trap is the type of the `1`. A plain `1` is a **signed int**. `1 << 31` shifts into the sign bit, which is undefined behaviour, and `1 << 32` is undefined for any 32-bit type: the shift count must be smaller than the width. Write `1u << n` for 32-bit masks and `1ull << n` (or `UINT64_C(1) << n`) for 64-bit ones.

Shifting a negative number right is implementation-defined (most compilers copy the sign bit), and shifting it left is undefined. Another reason to stay unsigned.

### interview
For flags I build a mask with one-u shifted left by the bit number, then or to set, and with the inverted mask to clear, xor to toggle and and to test. I keep bit work in unsigned types: shifting a one into the sign bit of a signed int, or shifting by the type's width or more, is undefined behaviour.

### task
Write the four helpers for a 32-bit value, where `n` is a bit number from 0 to 31:

- `set_bit(uint32_t x, unsigned n)`: `x` with bit `n` set;
- `clear_bit(uint32_t x, unsigned n)`: `x` with bit `n` cleared;
- `toggle_bit(uint32_t x, unsigned n)`: `x` with bit `n` flipped;
- `test_bit(uint32_t x, unsigned n)`: `true` when bit `n` is set.

The starter builds its masks from a signed `1`, and its `clear_bit` keeps the wrong bits.

### hints
1. Run the starter and read the message for bit 31. What is the type of the literal 1?
2. Make every mask from an unsigned one.
3. Clearing means keeping every bit except one: AND with the inverted mask.

## step bit-tricks
title: "Count bits, powers of two, byte order"
kind: code
lang: c
check: lib
minutes: 8

### concept
Three small functions that interviewers like, each built on one idea.

**`x & (x - 1)` clears the lowest set bit.** Subtracting 1 flips the lowest set bit to 0 and the zeros below it to 1; the AND removes them all.

```
x      = 0110 1000
x - 1  = 0110 0111
x&(x-1)= 0110 0000
```

- Counting set bits: repeat until `x` is 0 and count the rounds (Kernighan's method: one round per set bit).
- A power of two has exactly one set bit, so `x & (x - 1)` is 0. Zero has none, so it needs its own test.

**Byte order (endianness).** A 32-bit value is 4 bytes in memory. A *little-endian* machine (x86, ARM in practice, this sandbox) stores the lowest byte first; network protocols send the highest byte first (*big-endian*). Converting is a byte swap, done with shifts and masks:

```c
uint32_t b0 = (x >> 0) & 0xFF;     // the lowest byte
uint32_t b3 = (x >> 24) & 0xFF;    // the highest byte
```

`htonl` and `ntohl` do this for you on real systems. You should still be able to write it.

### interview
x and x minus one clears the lowest set bit. That gives a popcount that loops once per set bit, and a power-of-two test: non-zero, and x and x minus one is zero. For byte order I extract bytes with shifts and a mask of FF and reassemble them reversed; real code uses htonl and ntohl, since network byte order is big-endian and most machines are little-endian.

### task
Write:

- `count_bits(uint32_t x)`: how many bits are 1;
- `is_power_of_two(uint32_t x)`: `true` for 1, 2, 4, 8, ... and `false` for 0 and everything else;
- `swap_bytes(uint32_t x)`: the four bytes in reverse order (`0x11223344` becomes `0x44332211`).

The starter shifts by 32, says 0 is a power of two, and swaps only two of the four bytes.

### hints
1. A loop that tests bit 0 up to bit 32 tests 33 bits. A shift by 32 is not defined for a 32-bit value.
2. Zero has no set bit at all, so the expression with x minus one is zero for it too. Test for non-zero first.
3. Take each of the four bytes with a right shift and a mask, move it to its mirrored position with a left shift, and OR the four together.
