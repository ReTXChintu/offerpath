A commit after every message is slow. `startImport({ consumer, save }, { every })` imports products from the topic `products`, which has **one partition**. Leave auto-commit off, and commit only **after every `every`-th message** that was saved (for example after 3, 6, 9…), with the right offset.

A crash may then repeat up to `every - 1` finished messages, and the one in progress, but it must never lose one.
