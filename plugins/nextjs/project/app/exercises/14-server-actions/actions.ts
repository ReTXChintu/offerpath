"use server";
// "use server" at the top: every exported function here is a Server Action.

import { addNote } from "./store";

// Exercise 14
// TODO: read the "title" field, ignore an empty one, add the note, then tell Next.js
// that /exercises/14-server-actions must show fresh data.

export async function createNote(formData: FormData) {
}
