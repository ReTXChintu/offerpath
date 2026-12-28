// ==== file: app/exercises/13-route-handlers/api/notes/[id]/route.ts ====
import { NextResponse } from "next/server";
import { getNoteById } from "../../../notes-store";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const note = getNoteById(id);
  if (!note) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(note);
}
