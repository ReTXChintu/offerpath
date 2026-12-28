// ==== file: app/exercises/14-server-actions/actions.ts ====
"use server";

import { revalidatePath } from "next/cache";
import { addNote } from "./store";

export async function createNote(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim();
  if (!title) return;
  // Real apps: check the user is logged in and validate the input here.
  addNote(title);
  revalidatePath("/exercises/14-server-actions");
}

// ==== file: app/exercises/14-server-actions/page.tsx ====
import { createNote } from "./actions";
import { listNotes } from "./store";

export default function ServerActionsPage() {
  const notes = listNotes();
  return (
    <div>
      <h1>Exercise 14: Server Actions</h1>
      {/* A real HTML form: it works even before JavaScript loads. */}
      <form action={createNote}>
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
