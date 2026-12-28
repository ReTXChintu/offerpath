import { store } from "@/lib/store";

export type Note = { id: string; title: string };

const notes = () => store<Note[]>("route-handler-notes", () => [{ id: "1", title: "First note" }]);

export function getNotes() {
  return notes();
}

export function getNoteById(id: string) {
  return notes().find((n) => n.id === id);
}

export function addNote(title: string): Note {
  const note = { id: String(notes().length + 1), title };
  notes().push(note);
  return note;
}
