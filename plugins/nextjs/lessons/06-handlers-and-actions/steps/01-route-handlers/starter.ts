// ==== file: app/exercises/13-route-handlers/api/notes/route.ts ====
import { NextResponse } from "next/server";
import { addNote, getNotes } from "../../notes-store";

// Exercise 13: GET and POST /exercises/13-route-handlers/api/notes
// TODO 1 (GET): every note as JSON, status 200.
// TODO 2 (POST): read the JSON body. No title (or an empty one): { error: "title is required" }
//         with status 400. Else add the note and answer it with status 201.

export async function GET() {
  return NextResponse.json({ todo: "return the notes" }, { status: 501 });
}

export async function POST(request: Request) {
  return NextResponse.json({ todo: "create a note" }, { status: 501 });
}
