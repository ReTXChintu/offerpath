---
id: project
title: "Project: a job applications list"
order: 14
minutes: 45
interviewWeight: 2
topics: [angular, angular project]
project: true
---

## concept
A small feature as you would build it at work, in three pieces: a search that can't show a stale answer, a form that checks its input, and a board with a store that puts the two ideas together. Everything is signals and `OnPush`.

There is less help in the starters now. How you build each piece is your decision: the checks only look at the page, the requests and the emitted events.

## step search
title: "Part 1: a search that never lies"
kind: code
lang: typescript
check: script
minutes: 15

### concept
Before you write, name the **states** of a search box: waiting for the answer, results, nothing found, failed. Most bugs in such boxes are two of them on the page at once, or one of them missing.

You have two ways now, and both are good answers in an interview:

- RxJS: a `Subject` (or `toObservable` of a signal), `debounceTime`, `switchMap` with an inner `catchError` and `startWith`, then `toSignal`;
- signals: `debounced()` (still experimental in version 22) or a timer in an effect, and `httpResource`, which cancels by itself.

### interview
For a typeahead I model one state: loading, ready or failed. I debounce the input, and switchMap to the request, so a new term cancels the old one. The error is caught inside, so the box survives a failure. The result is one signal the template switches on, so loading and results can never both be shown.

### task
Build `ApplicationSearch` with the given `ApplicationsApi`. On the page: an `<input>`, a `<p class="status">` and one `<li>` per application (**Orbit: Frontend Engineer**).

- At the start it searches for the empty text. Later, 250 ms after the last key; the same text again sends nothing.
- A newer search cancels the older one.
- The status is **Searching…** while a request runs, then **2 applications**, or **Nothing found**, or **The search failed**.
- There are no results on the page next to *Searching…* or *The search failed*.
- After a failure the next search works.

### hints
1. Write the type of the state first, with one kind for each thing the status can say. Then ask for each requirement which operator it is, and whether it belongs to the outer pipe or to one request.
2. Let a Subject collect the typed text, debounce it, start it with the empty text and skip repeats. Switch to the API's search, and there map to a ready state, catch to a failed state and start with a loading state. Turn it into a signal with an initial loading state. The template switches on the kind; the results are listed only in the ready state.

### why
Four states, one signal, and no way to show two of them. The check answered late, wrongly and not at all, and the page always told the truth.

## step form
title: "Part 2: the form"
kind: code
lang: typescript
check: script
minutes: 15

### concept
A form is a small contract: when does it complain, what does it give away, and what happens **while saving**?

- The form doesn't save. It emits what was entered, and the owner (a page, a store) talks to the server. So it can be reused for editing, and tested without HTTP.
- `saving` and `serverError` come back in as inputs. The server knows things no validator can.
- Three layers against a double submit: the disabled button, the check in the handler (Enter submits too), and `exhaustMap` or an idempotency key behind it.

Use the reactive or the signal form, whichever you want to practise.

### interview
My form components only collect and validate; the parent saves and passes back saving and the server's error. Errors appear after a field was touched or after a submit. While saving, the button is disabled and the submit handler refuses too. Client validation is for the user's comfort, and the server validates everything again.

### task
Build `ApplicationForm`. Fields: `.company`, `.link`, `.sent` (type `date`). Each field's message is a `<p>` with the class given here, shown after the field was left or after a submit:

- company: at least 2 characters without the spaces around it: `.company-error` **Enter the company**;
- link: starts with `https://`: `.link-error` **Enter a link that starts with https://**;
- sent: given, and not in the future: `.sent-error` **Enter a day up to today**.

Submitting:

- a valid form emits `created` with `{ company, link, sent }`, the company without the spaces around it;
- an invalid one emits nothing and shows every message;
- while `saving` is true the button is disabled, and a submit emits nothing;
- `serverError`, if there is one, is shown in `<p class="server-error">`.

### hints
1. Two of the three rules are not among the built-in validators in the way you need them. Small functions of a control are enough, and dates as text in the form year-month-day can be compared directly.
2. With a reactive form: a validator that trims before it counts, the built-in pattern for the link, and one that compares the text with today's ISO date and refuses an empty value. The save method returns at once while saving, marks everything as touched when invalid, and otherwise emits the raw value with the trimmed company.

### why
The form knows nothing of a server, and still handles the server's no. The Enter key during saving was the check most forms fail.

## step board
title: "Part 3: a board that undoes its mistakes"
kind: code
lang: typescript
check: script
minutes: 15

### concept
**Optimistic update**: change the page first, then ask the server, and take it back if it refuses. It feels instant, and the hard part is taking it back.

The usual mistake is to keep a copy of the whole list and restore it on an error:

```text
move A → (list copied) → move B → B saved → A refused → list restored: B's move is gone
```

So undo only **what this change did**: put back that one application's old status, in the list as it is now.

And only what changed should be checked again: with a new object for the changed application, and the **same** objects for the others, `OnPush` skips the other rows by itself.

### interview
For an optimistic update I change the state at once, send the request, and on an error revert only that item, not a snapshot of the whole list, because other changes may have happened since. I replace just the changed object, so OnPush rows with an unchanged input aren't checked again. And I tell the user that it was undone.

### task
Finish `ApplicationsStore` and use it in `Board` and `ApplicationRow`.

- `store.load()` gets `GET /api/applications`; `Board` calls it at the start.
- `counts` is derived: how many are `applied`, `interview` and `offer`; the board shows it as **applied 2, interview 1, offer 0** in `<p class="counts">`.
- A row shows **Orbit: applied** in its `<span>`, and its button moves it one status on. An `offer` has no button.
- `store.move(id, status)` changes the page at once and sends `PATCH /api/applications/:id` with `{ status }`.
- If that fails, only this application goes back, and `<p class="error">` says **Could not move Orbit**. The next move clears the message.
- Moving one application checks only its own row again.

### hints
1. Begin with the store: a private list, the read-only parts, and one small function that sets the status of one id. Both the move and its undo are calls of it.
2. In move remember the application's old status, clear the error, set the new status by mapping over the list and replacing only that object, and subscribe to the patch. In its error callback set the old status for that id again and the message. The row takes the application as an input and asks the store to move it; the counts are a computed over the list.

### why
Two moves crossed, one was refused, and the other survived. Untouched rows were not checked at all, although you never wrote a line about performance.
