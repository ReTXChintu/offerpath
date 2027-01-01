`Batches(ids, limit)` splits a list of ids into batches of at most `limit`, for a database that takes a limited number of values per query.

It copies every id, which is slow and not needed, and it loses the last, incomplete batch. Return parts of the original list, without copying the ids, and **without spare capacity**, so that appending to a batch can't change the next one. An empty list has no batches.
