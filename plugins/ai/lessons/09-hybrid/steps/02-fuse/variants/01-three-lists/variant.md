A shop searches its products in three ways: by meaning, by keywords, and "people also bought". The first two are more reliable, so the lists have **weights**.

Write `fuseWeighted(rankings, { k, minLists })`. `rankings` is a list of `{ rows, weight }`; `rows` have an `id`, best first.

- A row gets `weight / (60 + place)` for each list it is in, with the place counted from 1. The parts are added up.
- Rows that are in fewer than `minLists` lists are left out.
- Return the best `k` as `{ id, sum }`, best first. With equal sums, the row that appears first in the earlier list comes first.
