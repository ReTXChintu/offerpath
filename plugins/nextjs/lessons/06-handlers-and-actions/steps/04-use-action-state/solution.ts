// ==== file: app/exercises/15-action-state/actions.ts ====
"use server";

import { revalidatePath } from "next/cache";
import { addNote } from "./store";

export type State = { error?: string; message?: string };

export async function saveNote(prev: State, formData: FormData): Promise<State> {
  const title = String(formData.get("title") ?? "").trim();
  if (title.length < 3) {
    return { error: "Title must be at least 3 characters" }; // expected error = return value
  }
  addNote(title);
  revalidatePath("/exercises/15-action-state");
  return { message: "Saved!" };
}

// ==== file: app/exercises/15-action-state/NoteForm.tsx ====
"use client";

import { useActionState } from "react";
import { saveNote, type State } from "./actions";

export default function NoteForm() {
  const [state, formAction, pending] = useActionState<State, FormData>(saveNote, {});
  return (
    <form action={formAction}>
      <input name="title" placeholder="At least 3 characters" />
      <button type="submit" disabled={pending}>
        {pending ? "Saving..." : "Save"}
      </button>
      {state.error && <p role="alert" style={{ color: "#f87171" }}>{state.error}</p>}
      {state.message && <p style={{ color: "#4ade80" }}>{state.message}</p>}
    </form>
  );
}
