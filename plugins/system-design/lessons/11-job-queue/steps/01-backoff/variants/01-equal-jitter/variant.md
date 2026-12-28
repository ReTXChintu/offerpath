A webhook sender wants every retry to wait **at least** a little, so it uses **equal jitter**: half of the capped backoff is fixed, and the other half is random.

Write `backoffDelay(attempt, { baseMs = 1000, capMs = 30_000, random = Math.random } = {})` (attempt 1 is the first retry): take `capped = min(capMs, baseMs × 2^(attempt − 1))`, and return `capped / 2 + random() × capped / 2`, rounded down to whole ms.
