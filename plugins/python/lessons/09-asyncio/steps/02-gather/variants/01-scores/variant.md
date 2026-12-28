`fetch_score` is an async function: `await fetch_score(name)` returns a player's score (an int), or raises.

1. `scores(names, fetch_score)` returns a **dict** of name → score, fetching them all at the same time (five calls of 0.2 s must take well under a second).
2. `total_known(names, fetch_score)` never raises; it returns the sum of the scores that could be fetched, skipping the ones that raised.
