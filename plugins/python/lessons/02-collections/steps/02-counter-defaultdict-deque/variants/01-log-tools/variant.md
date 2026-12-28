Logs arrive as dicts like `{"service": "api", "level": "ERROR", "message": "db timeout"}`. Write:

1. `level_counts(logs)`: a `Counter` of levels; return `counts.most_common()` (every level with its count, most common first).
2. `messages_by_service(logs)`: a plain `dict` of service → list of messages, in order.
3. `class LastErrors`: `LastErrors(limit)`, `.add(log)` keeps the log **only if** its level is `"ERROR"`, and `.messages()` returns a list of the messages of the last `limit` errors, oldest first.
