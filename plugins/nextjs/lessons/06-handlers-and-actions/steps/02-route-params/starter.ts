// ==== file: app/exercises/13-route-handlers/api/notes/[id]/route.ts ====
import { NextResponse } from "next/server";
import { getNoteById } from "../../../notes-store";

// Exercise 13: GET /exercises/13-route-handlers/api/notes/[id]
// TODO: the note with this id (200), or { error: "not found" } with status 404.

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return NextResponse.json({ todo: "return one note" }, { status: 501 });
}
