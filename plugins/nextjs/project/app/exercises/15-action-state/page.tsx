import NoteForm from "./NoteForm";
import { listNotes } from "./store";

export default function ActionStatePage() {
  return (
    <div>
      <h1>Exercise 15: useActionState</h1>
      <NoteForm />
      <ul data-testid="notes">
        {listNotes().map((n, i) => (
          <li key={i}>{n}</li>
        ))}
      </ul>
    </div>
  );
}
