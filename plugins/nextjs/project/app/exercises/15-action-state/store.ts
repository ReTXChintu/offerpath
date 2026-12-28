import { store } from "@/lib/store";

const notes = () => store<string[]>("action-state-notes", () => ["Validated note"]);

export function listNotes() {
  return notes();
}

export function addNote(title: string) {
  notes().push(title);
}
