`NoteViewSet` shows every note to everyone. Change it:

- only signed-in users, and each one sees, changes and deletes only their **own** notes: somebody else's is a 404;
- the list leaves out archived notes, but a note can still be read by its id;
- a new note belongs to the signed-in user;
- `POST /notes/<id>/archive/` archives one of your notes and answers **204** with no body.
