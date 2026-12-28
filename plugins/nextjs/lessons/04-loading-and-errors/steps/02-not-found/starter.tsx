// ==== file: app/exercises/10-errors/notes/[id]/page.tsx ====
import { getNote } from "../../notes";

// Exercise 10
// TODO: a missing note must give a real 404 and the not-found page of this folder.

export default async function NotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const note = await getNote(id);
  return (
    <div>
      <h1>Note {id}</h1>
      <p>{note?.text ?? "(missing - but the status is still 200!)"}</p>
    </div>
  );
}

// ==== file: app/exercises/10-errors/notes/[id]/not-found.tsx ====
// TODO: the 404 page for a note: a heading "Note not found".
export default function NoteNotFound() {
  return null;
}
