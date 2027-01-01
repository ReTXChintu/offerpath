---
id: project
title: "Project: a job board"
order: 15
minutes: 45
interviewWeight: 2
topics: [vue, vue project]
project: true
---

## concept
A small feature as you would build it at work, in three pieces: a search that can't show a stale answer, a form that checks its input, and a board with a Pinia store that puts the two ideas together.

There is less help in the starters now. How you build each piece is your decision: the checks only look at the page, the requests and the emitted events.

## step search
title: "Part 1: a search that never lies"
kind: code
lang: vue
check: script
minutes: 15

### concept
Before you write, name the **states** of a search box: waiting for the answer, results, nothing found, failed. Most bugs in such boxes are two of them on the page at once, or one of them missing. So keep **one** state, not four booleans:

```ts
type State =
  | { kind: 'searching' }
  | { kind: 'failed' }
  | { kind: 'ready'; jobs: Job[] };
```

Two things happen to the typed text before it becomes a request: it waits until the typing stops (a debounce), and a newer text makes the older request worthless. Both are the same clean-up: a new run ends whatever the old one still has, its timer or its request.

### interview
For a typeahead I model one state: searching, ready or failed. I watch the query, and each run waits 250 milliseconds and then fetches with an AbortController. The clean-up clears the timer and aborts the request, so a stale answer can never be shown. Errors become a state, so the box survives a failure. I'd move this into a composable, so that the component only renders the state.

### task
Build `JobSearch.vue`. On the page: an `<input>`, a `<p class="status">` and one `<li>` per job (**Orbit: Frontend Engineer**). The address is `/api/jobs?q=` followed by the text, encoded.

- At the start it searches for the empty text, without waiting. Later, 250 ms after the last key.
- The same text again sends nothing: typing a letter and taking it back within the 250 ms asks nobody.
- A newer search cancels the older one.
- The status is **Searching…** while a request runs, then **2 jobs** (**1 job**), or **Nothing found**, or **The search failed**.
- There are no results on the page next to *Searching…* or *The search failed*.
- After a failure the next search works.

### hints
1. There are two texts: what is in the field now, and what was asked for. Which of them changes at once, and which after a pause? Whoever follows the second one gets "the same text again" for free.
2. Keep the typed text and the asked text in two refs. A watcher on the first sets the second after a timeout, and clears the timeout in its clean-up. A second watcher, with immediate, follows the asked text: it sets the state to searching, fetches with a signal that its clean-up aborts, and sets ready or failed, unless it was aborted. The status is a computed over the state.

### why
Two small watchers, each with one clean-up, and one state. The check answered late, wrongly and not at all, and the page always told the truth.

## step form
title: "Part 2: the form"
kind: code
lang: vue
check: script
minutes: 15

### concept
A form is a small contract: when does it complain, what does it give away, and what happens **while saving**?

- The form doesn't save. It emits what was entered, and the owner (a page, a store) talks to the server. So it can be reused for editing, and tested without requests.
- `saving` and `serverError` come back in as props. The server knows things no check in the browser can.
- A double submit needs more than the disabled button: Enter in a field submits too. So the handler refuses as well.

### interview
My form components only collect and validate; the parent saves and passes back saving and the server's error. Errors appear after a field was touched or after a submit. While saving, the button is disabled and the submit handler refuses too. Validation in the browser is for the user's comfort, and the server validates everything again.

### task
Build `JobForm.vue`. Fields: `.company`, `.link`, `.sent` (type `date`). Each field's message is a `<p>` with the class given here, shown after the field was left or after a submit:

- company: at least 2 characters without the spaces around it: `.company-error` **Enter the company**;
- link: starts with `https://` and goes on after it: `.link-error` **Enter a link that starts with https://**;
- sent: given, and not in the future: `.sent-error` **Enter a day up to today**.

Submitting:

- a valid form emits `created` with `{ company, link, sent }`, the company without the spaces around it;
- an invalid one emits nothing and shows every message;
- while `saving` is true the button is disabled, and a submit emits nothing;
- `serverError`, if there is one, is shown in `<p class="server-error">`.

### hints
1. It is the form of lesson 10 with other rules and two more props. Dates as text in the form year-month-day can be compared directly.
2. Keep the values in one object and compute the three messages from it. Take today as the first ten characters of the ISO date, and refuse an empty day. The submit function returns at once while saving, marks everything as touched, returns if there is a message, and otherwise emits a copy with the trimmed company.

### why
The form knows nothing of a server, and still handles the server's no. The Enter key during saving was the check most forms fail.

## step board
title: "Part 3: a board that undoes its mistakes"
kind: code
lang: vue
check: script
minutes: 15

### concept
**Optimistic update**: change the page first, then ask the server, and take it back if it refuses. It feels instant, and the hard part is taking it back.

The usual mistake is to keep a copy of the whole list and restore it on an error:

```text
move A → (list copied) → move B → B saved → A refused → list restored: B's move is gone
```

So undo only **what this change did**: put back that one job's old status, in the list as it is now.

Vue helps with the rest: if you change one property of one job, only the components that read that property render again.

### interview
For an optimistic update I change the state at once, send the request, and on an error revert only that item, not a snapshot of the whole list, because other changes may have happened since. In Vue I can change the one property in the store, so only the row that reads it re-renders. And I tell the user that it was undone.

### task
Finish the store `useBoard` in `board.ts`, and use it in `Board.vue` and `JobRow.vue`.

- `load()` gets `/api/applications`; `Board` calls it at the start.
- `counts` is derived: how many are `applied`, `interview` and `offer`; the board shows it as **applied 2, interview 1, offer 0** in `<p class="counts">`.
- A row shows **Orbit: applied** in its `<span>`, and its button moves it one status on. An `offer` has no button.
- `move(id, status)` changes the page at once and sends `PATCH /api/applications/<id>` with `{ status }` as JSON.
- If that fails (an error status, or no connection), only this job goes back, and `<p class="error">` says **Could not move Orbit**. The next move clears the message.
- Moving one job renders only its own row again.

### hints
1. Begin with the store: the list, the message, and the counts as a question about the list. What must move remember to undo its own change, and nothing else?
2. In move find the job, remember its old status, clear the message and set the new status. Then await the request in a try; if it fails or isn't ok, set the old status on that same job again and write the message. Give the row only its job as a prop, and let it call the store.

### why
Two moves crossed, one was refused, and the other survived. Untouched rows were not rendered at all, although you never wrote a line about performance.
