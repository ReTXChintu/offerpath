// ==== file: app/exercises/15-action-state/actions.ts ====
"use server";

import { addNote } from "./store";

export type State = { error?: string; message?: string };

// Exercise 15: with useActionState the action gets (previousState, formData).
// TODO: an empty title returns { error: "Title is required" }; one longer than 40 characters
// returns { error: "Title must be at most 40 characters" }. Else save it, refresh
// /exercises/15-action-state and return { message: "Saved!" }.

export async function saveNote(prev: State, formData: FormData): Promise<State> {
  return {};
}

// ==== file: app/exercises/15-action-state/NoteForm.tsx ====
"use client";

import { saveNote } from "./actions";

// Exercise 15
// TODO: connect the form to saveNote through a React hook that keeps the action's
// returned state. Disable the button while it runs, show state.error in
// <p role="alert"> and state.message in a <p>.

export default function NoteForm() {
  return (
    <form>
      <input name="title" placeholder="At least 3 characters" />
      <button type="submit">Save</button>
    </form>
  );
}
