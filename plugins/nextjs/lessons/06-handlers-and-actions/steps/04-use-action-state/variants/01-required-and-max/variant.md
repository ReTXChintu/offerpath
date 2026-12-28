New rules for `saveNote(prev, formData)` in `actions.ts`: an empty title (after trimming) returns `{ error: "Title is required" }`, and a title **longer than 40 characters** returns `{ error: "Title must be at most 40 characters" }`. Otherwise `addNote(title)`, `revalidatePath("/exercises/15-action-state")` and return `{ message: "Saved!" }`.

`NoteForm.tsx` connects the form with `useActionState(saveNote, {})`, disables the button while pending, and shows `state.error` in `<p role="alert">` and `state.message` in a `<p>`.
