`TotalSize(urls, limit, size)` asks for the size of every file and adds them up. It starts all requests at once, which the other side doesn't like, and it adds up with a data race.

Make at most `limit` requests run at the same time, keep that number busy, and add up safely. When some requests fail, return `0` and one of the errors, after all goroutines have ended. An empty list gives `0`.
