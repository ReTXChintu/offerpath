Your `deepEqual` from the step is the starter. It has a hidden bug: `deepEqual(new Date('2026-01-01'), new Date('2030-01-01'))` returns **true**, because a Date has no own keys.

Make `deepEqual` compare **Dates by their time**, anywhere in the data. A Date never equals a non-Date. Everything else works as before.
