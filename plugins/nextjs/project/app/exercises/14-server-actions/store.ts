import { store } from "@/lib/store";

const notes = () => store<string[]>("action-notes", () => ["Learn Server Actions"]);

export function listNotes() {
  return notes();
}

export function addNote(title: string) {
  notes().push(title);
}
