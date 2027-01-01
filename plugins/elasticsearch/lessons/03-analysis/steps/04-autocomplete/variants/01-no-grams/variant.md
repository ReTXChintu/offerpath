The shop already has its index `products`, where `name` is a normal `text` field. Nobody wants a new index just for the search box.

Write `suggest(client, typed)` for it, **without n-grams**: the words that are finished must be in the name, and the last one is a beginning. `wireless keyb` finds "Wireless keyboard". Return at most **5** names as an array of strings, and nothing for an empty text.
