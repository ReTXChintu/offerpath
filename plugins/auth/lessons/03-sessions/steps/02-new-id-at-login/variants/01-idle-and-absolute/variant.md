A stolen session id should not work for ever. Write `createSessions({ idleMs, maxMs })` with:

- `start(userId)`: a new random id for a new session;
- `find(id)`: the `userId`, or `null` when there is no such session;
- `end(id)`: the session is over.

A session ends by itself **`idleMs` after its last use** (each `find` counts as a use), and at the latest **`maxMs` after its start**, however busy it is. An ended session must not stay in memory once somebody has asked for it.

Also export the `size()` of the store, so the checks can look: `createSessions` returns `{ start, find, end, size }`.
