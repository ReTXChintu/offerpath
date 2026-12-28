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
