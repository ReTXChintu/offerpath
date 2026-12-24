1. Define `ProductPatch` from `Product`: every field optional, and no `sku` (the sku never changes).
2. Make `applyPatch(product, patch)` return a **new** product with the patch applied, without changing `product`.

`applyPatch(product, { sku: 'X' })` must be a **type error**.
