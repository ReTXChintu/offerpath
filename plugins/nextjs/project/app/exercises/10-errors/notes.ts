import { sleep } from "@/lib/data";

const NOTES = [
  { id: "1", text: "Buy milk" },
  { id: "2", text: "Learn Next.js error handling" },
];

export async function getNote(id: string) {
  await sleep(50);
  return NOTES.find((n) => n.id === id);
}
