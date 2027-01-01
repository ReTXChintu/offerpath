`Recent` keeps the last searches of all users, newest first, at most `max` of them. Many requests use it at the same time; the checks run it with the race detector.

Make it safe for that. `List` returns a slice that the caller can keep and change without touching `Recent`'s own.
