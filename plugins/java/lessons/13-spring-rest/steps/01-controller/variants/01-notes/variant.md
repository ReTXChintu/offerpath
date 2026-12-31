Write `NoteController` for `/notes`, on top of the given bean `NoteStore`:

- `GET /notes`: all notes; with `?pinned=true` or `?pinned=false` only those
- `GET /notes/{id}`: the note, or 404
- `POST /notes` with `{"text": …}`: 201, the saved note as the body, and a `Location` header `/notes/<id>`
- `PUT /notes/{id}/pin`: pins the note, 204; or 404 when there is no such note
