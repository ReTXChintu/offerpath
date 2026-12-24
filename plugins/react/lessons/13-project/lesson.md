---
id: project
title: "Mini project: a job tracker board"
order: 13
minutes: 25
interviewWeight: 2
topics: [react, project, usereducer, forms, keys, custom hooks, usememo]
project: true
---

## concept
A small board to track your own job applications, built in two steps, using what this plugin taught: a reducer for the board, a controlled form with validation, stable keys, then a debounced search with a memoized filter. This is the kind of task a live React round asks for in 30 to 45 minutes. Talk while you build: say the state shape first.

## step board
title: The board: columns, a form and a reducer
kind: code
lang: jsx
check: script
minutes: 12

### concept
Plan before you type:

- **State shape**: one array of jobs, `{ id, title, company, status }`, with `status` one of `applied`, `interview`, `offer`. The three columns are **derived** by filtering it during render; don't keep three arrays in sync.
- **Updates** in a reducer: `added` and `moved`. The reducer stays pure; make the new id **before** dispatching (in the handler), not inside the reducer.
- **The form** is controlled, with one validation message.
- **Keys** are the job ids.

### interview
I'd keep one array of jobs with a status field and derive the columns by filtering, so there's one source of truth. Changes go through a reducer with added and moved actions, the id is created in the event handler to keep the reducer pure, the form is controlled with validation, and the rows use the job id as key.

### task
Build `JobBoard` (default export). It gets `initialJobs` (an array of `{ id, title, company, status }`).

- Three sections, each with an `h2`: `Applied`, `Interview`, `Offer`, listing their jobs as `<li>` items whose text starts with `<title> at <company>`.
- Each job in Applied or Interview has a button `Move <title>` that moves it to the next column. Jobs in Offer have no button.
- A form with `Title` and `Company` inputs and an `Add` button adds a job to Applied. If either field is empty (after trimming), show `Title and company are required` with `role="alert"` and add nothing. After adding, both inputs are cleared.

### hints
1. Write the reducer first with two actions, added and moved, and keep the column order in a small array so moved can find the next status. Then call useReducer with initialJobs.
2. Render the three sections by mapping over the column list and filtering the jobs by status. The form keeps title, company and an error message in state; its submit handler prevents the default, validates, dispatches added with a new id and clears the fields.

## step board-search
title: Search the board, debounced
kind: code
lang: jsx
check: script
minutes: 10

### concept
Now add search. Filtering a few jobs is cheap, but imagine hundreds plus a slow highlight: you don't want to filter on every keystroke.

- Keep the **typed text** in state (the input stays responsive).
- **Debounce** it (`useDebounce`, from the custom hooks lesson) and filter with the debounced text.
- Compute the filtered list with **`useMemo`**, depending on the jobs and the debounced query.
- Show how many jobs match.

### interview
I keep the typed text in state for a responsive input, debounce it so filtering runs only when the user pauses, and compute the filtered list with useMemo from the jobs and the debounced query. The columns are still derived from that one list.

### task
Extend your board (the starter is the previous step's solution):

- add an input labelled `Search jobs`;
- 200 ms after typing stops, show only jobs whose title or company contains the text (case does not matter), in every column;
- above the columns, show `Showing N of M jobs`;
- adding and moving must still work while a search is active.

### hints
1. Write a small useDebounce hook (state plus a timeout in an effect, cleared in the cleanup) and call it with the typed query and 200.
2. Build the visible list with useMemo from the jobs and the debounced query, render the columns from that list instead of all jobs, and print the count line from its length and the full length.
