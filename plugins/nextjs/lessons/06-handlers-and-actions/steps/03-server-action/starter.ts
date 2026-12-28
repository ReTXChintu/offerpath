// ==== file: app/exercises/14-server-actions/actions.ts ====
"use server";
// "use server" at the top: every exported function here is a Server Action.

import { addNote } from "./store";

// Exercise 14
// TODO: read the "title" field, ignore an empty one, add the note, then tell Next.js
// that /exercises/14-server-actions must show fresh data.

export async function createNote(formData: FormData) {
}

// ==== file: app/exercises/14-server-actions/page.tsx ====
import { createNote } from "./actions";
import { listNotes } from "./store";

// Exercise 14
// TODO: make the form call the createNote Server Action.

export default function ServerActionsPage() {
  const notes = listNotes();
  return (
    <div>
      <h1>Exercise 14: Server Actions</h1>
      <form>
        <input name="title" placeholder="New note" />
        <button type="submit">Add</button>
      </form>
      <ul data-testid="notes">
        {notes.map((n, i) => (
          <li key={i}>{n}</li>
        ))}
      </ul>
    </div>
  );
}
