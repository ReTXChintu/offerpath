// ==== file: app/exercises/10-errors/notes/[id]/page.tsx ====
import { notFound } from "next/navigation";
import { getNote } from "../../notes";

export default async function NotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const note = await getNote(id);
  if (!note) notFound(); // 404 status + the nearest not-found.tsx
  return (
    <div>
      <h1>Note {id}</h1>
      <p>{note.text}</p>
    </div>
  );
}

// ==== file: app/exercises/10-errors/notes/[id]/not-found.tsx ====
import Link from "next/link";

export default function NoteNotFound() {
  return (
    <div>
      <h1>Note not found</h1>
      <Link href="/exercises/10-errors/notes/1">Open note 1</Link>
    </div>
  );
}
