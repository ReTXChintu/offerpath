---
id: handlers-and-actions
title: Route handlers and Server Actions
order: 6
minutes: 22
interviewWeight: 3
topics: [nextjs, route handlers, api routes, server actions, useactionstate, forms]
---

## step route-handlers
title: A route handler: GET and POST
kind: code
lang: ts
check: script
minutes: 6

### concept
A **`route.ts`** file makes an API endpoint. Export functions named after HTTP methods (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`). They use the web's `Request` and `Response`; `NextResponse` adds helpers:

```ts
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  if (!body.email) return NextResponse.json({ error: "email is required" }, { status: 400 });
  return NextResponse.json(await subscribe(body.email), { status: 201 });
}
```

- A folder can't have both `page.tsx` and `route.ts`.
- Return the right **status**: 200 OK, 201 Created, 400 Bad Request, 404 Not Found.
- Use them for webhooks, mobile apps and other outside clients. For your own forms, Server Actions are simpler.

### interview
Route handlers are route.ts files that export functions per HTTP method, using the web Request and Response. I use them for webhooks and external clients and return proper status codes; for my own app's mutations I prefer Server Actions.

### task
Finish `api/notes/route.ts` (the URL is `/exercises/13-route-handlers/api/notes`), using `getNotes()` and `addNote(title)` from the notes store:

- `GET`: every note as JSON, status 200.
- `POST`: read the JSON body. A missing or empty `title` gives `{ error: "title is required" }` with status **400**. Otherwise add the note and answer it with status **201**.

### hints
1. Each method is its own exported function. What does NextResponse.json take as a second argument to set the status?
2. In GET, return the notes through NextResponse.json. In POST, parse the body with request.json (catch a bad body), trim the title, answer the error object with status 400 when it is empty, and otherwise add the note and answer it with status 201.

## step route-params
title: A dynamic route handler
kind: code
lang: ts
check: script
minutes: 4

### concept
Dynamic segments work for route handlers too. The second argument holds `params`, a **Promise**:

```ts
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  ...
}
```

`Response.json(data, { status })` works as well, without any import.

### interview
A route handler in a dynamic folder gets params as the second argument, and like pages it's a Promise I await. For a missing resource I answer 404 with a small JSON error body.

### task
Finish `api/notes/[id]/route.ts`: await `params`, find the note with `getNoteById(id)`. Found: answer it (200). Not found: `{ error: "not found" }` with status **404**.

### hints
1. The id comes from the second argument of GET. What do you have to do with params first?
2. Destructure id from the awaited params, look the note up, and return NextResponse.json with the error object and status 404 when it is missing, or the note otherwise.

## step server-action
title: A Server Action in a form
kind: code
lang: tsx
check: script
minutes: 6

### concept
A **Server Action** (Server Function) is an async function that runs on the server but can be called from the page. Mark it with `"use server"` at the top of the file (or of the function). Pass it to a form: it receives the **`FormData`**, and Next.js makes the hidden POST endpoint for you.

```tsx
// actions.ts
"use server";
import { revalidatePath } from "next/cache";

export async function addTodo(formData: FormData) {
  const text = String(formData.get("text") ?? "").trim();
  if (!text) return;
  await db.todo.create({ data: { text } });
  revalidatePath("/todos");          // the page shows fresh data
}

// page.tsx
<form action={addTodo}><input name="text" /><button>Add</button></form>
```

- **Progressive enhancement**: the form works before JavaScript loads, because it is a real HTML form POST.
- A Server Action is a **public endpoint**: check the user and validate the input inside it, every time.

### interview
Server Actions are async server functions marked with "use server" that I can pass to a form's action. They get FormData, work without JavaScript, and after a mutation I call revalidatePath or revalidateTag. Each one is a public POST endpoint, so I validate input and check auth inside it.

### task
1. `actions.ts` already starts with `"use server"`. In `createNote`, read the `title` field, ignore an empty one, add it with `addNote(title)`, then call `revalidatePath("/exercises/14-server-actions")`.
2. `page.tsx`: make the form call `createNote`.

The check submits the form **without JavaScript**, like a browser that hasn't loaded it yet.

### hints
1. A form's action prop can take the server function itself. Inside the action, where does the input's value come from?
2. Read the title with get on the form data, turn it into a trimmed string, return early when it is empty, call addNote and then revalidatePath from next/cache with the page's path. In the page, set the form's action to createNote.

## step use-action-state
title: useActionState and validation errors
kind: code
lang: tsx
check: script
minutes: 6

### concept
To show **validation errors** from the server, use React's **`useActionState`** in a Client Component:

```tsx
const [state, formAction, pending] = useActionState(signUp, { error: "" });
```

- The action's signature changes: it gets the **previous state first**, then the `FormData`, and **returns** the new state: `async function signUp(prev: State, formData: FormData): Promise<State>`.
- Return expected errors as plain objects (`{ error: "…" }`); don't throw them.
- `pending` is true while the action runs, so you can disable the button. (`useFormStatus` from `react-dom` gives `pending` to a child component.)
- It still works without JavaScript: the server renders the page with the returned state.

### interview
For forms with validation I use useActionState: the Server Action receives the previous state and the FormData, validates on the server and returns an error object that the client renders. The hook also gives me a pending flag for the submit button, and the form still works before JavaScript loads.

### task
1. `actions.ts`: in `saveNote(prev, formData)`, a title shorter than 3 characters returns `{ error: "Title must be at least 3 characters" }`. Otherwise `addNote(title)`, `revalidatePath("/exercises/15-action-state")` and return `{ message: "Saved!" }`.
2. `NoteForm.tsx`: use `useActionState(saveNote, {})`, put the returned action on the form, disable the button while pending, show `state.error` in `<p role="alert">` and `state.message` in a `<p>`.

### hints
1. The hook returns three things: the current state, an action to give the form, and a pending flag. Where does the error text come from?
2. In the action, trim the title and return the error object when it is too short; after saving, revalidate and return the message object. In the form, import useActionState from react, destructure state, formAction and pending, set the form's action to formAction, set disabled to pending, and render the two paragraphs when their values are set.
