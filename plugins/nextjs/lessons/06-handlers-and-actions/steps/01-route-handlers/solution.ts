// ==== file: app/exercises/13-route-handlers/api/notes/route.ts ====
import { NextResponse } from "next/server";
import { addNote, getNotes } from "../../notes-store";

export async function GET() {
  return NextResponse.json(getNotes()); // 200
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { title?: unknown };
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) {
    return NextResponse.json({ error: "title is required" }, { status: 400 });
  }
  const note = addNote(title);
  return NextResponse.json(note, { status: 201 });
}
