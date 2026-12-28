"use server";

import { addNote } from "./store";

export type State = { error?: string; message?: string };

// Exercise 15: with useActionState the action gets (previousState, formData).
// TODO: a title under 3 characters returns { error: "Title must be at least 3 characters" }.
// Else save it, refresh /exercises/15-action-state and return { message: "Saved!" }.

export async function saveNote(prev: State, formData: FormData): Promise<State> {
  return {};
}
