Files belong to **teams** now, and a person can be in several. `createFiles({ memberships, files })` returns three async functions, each with the id of the signed-in user first:

- `list(userId)`: the files of all teams the user is in;
- `open(userId, fileId)`: the file, or `null` if it doesn't exist **or** the user isn't in its team;
- `move(userId, fileId, teamId)`: moves the file and returns `true`. The user must be in **both** teams, the one it leaves and the one it goes to. Else change nothing and return `false`.

You have `await memberships.teamsOf(userId)` (a list of team ids) and `files.all()`, `files.get(id)` (or `null`), `files.setTeam(id, teamId)`, all async. A file is `{ id, teamId, name }`.
