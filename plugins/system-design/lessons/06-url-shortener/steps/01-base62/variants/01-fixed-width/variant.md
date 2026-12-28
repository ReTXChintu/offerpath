The marketing team wants every short code to be **exactly 7 characters**, so links look the same.

Write `encode7(n)`: the base62 code of `n` (alphabet given), padded on the left with `'0'` to 7 characters. Numbers that need more than 7 characters can't be encoded: throw an `Error`. Also write `decode(code)`, which must accept the padded codes (`decode('0000010')` is 62).
