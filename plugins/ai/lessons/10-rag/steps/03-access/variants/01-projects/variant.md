A company searches its own project documents. Rights change every day, so they aren't in the session. `members.projectsOf(userId)` resolves with the ids of the projects the user belongs to right now.

Write `searchDocs({ llm, store, members }, session, question, k)`:

- `session` is `{ userId }` from the server. The user sees rows whose `projectId` is one of the user's projects or `'company'`, and only rows with the `status` `'published'`.
- Filter with `where` in both searches, `{ field: value }` or `{ field: ['one', 'of', 'these'] }`, with 20 candidates each, and return the best `k`. `fuse(lists, k)` is given.
- Someone in no project still sees the `'company'` rows.
- No `userId`: throw an `Error` with the `code` `'NO_ACCESS'`. If `projectsOf` fails, its error goes through. In both cases nothing is searched.
