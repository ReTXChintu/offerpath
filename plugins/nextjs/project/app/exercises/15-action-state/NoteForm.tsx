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
