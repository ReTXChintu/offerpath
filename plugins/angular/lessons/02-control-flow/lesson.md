---
id: control-flow
title: "Control flow: @if, @for, @defer"
order: 2
minutes: 19
interviewWeight: 3
topics: [angular, angular control flow, angular ngfor, angular track, angular defer]
---

## step if-for
title: Conditions and lists in a template
kind: code
lang: typescript
check: script
minutes: 6

### concept
JSX uses JavaScript for this: `&&`, a ternary, `map`. An Angular template has its own blocks:

```html
@if (user(); as u) {
  <p>Hello {{ u.name }}</p>
} @else if (loading()) {
  <p>Loading…</p>
} @else {
  <a href="/login">Log in</a>
}

@for (task of tasks(); track task.id; let i = $index) {
  <li>{{ i + 1 }}. {{ task.name }}</li>
} @empty {
  <li>Nothing to do.</li>
}

@let open = tasks().length;
<p>{{ open }} open</p>
```

- `track` is **required** in `@for` (the next step shows why).
- `@empty` is the list's "nothing here" branch.
- Inside `@for` you also have `$index`, `$first`, `$last`, `$even`, `$odd` and `$count`.
- `@switch (status()) { @case ('open') { … } @default { … } }`.
- `@let` names a value in the template.

**The older way**, in most existing code, is the structural directives: `*ngIf="user; else login"`, `*ngFor="let task of tasks; trackBy: byId"`, `[ngSwitch]`. They have to be imported (`CommonModule`), and they are deprecated since version 20.

### interview
Since version 17 templates have built-in blocks: @if with @else, @for with a required track and an @empty branch, @switch, and @let for a local name. They need no import and narrow types well. In older code the same is done by the structural directives *ngIf and *ngFor, which are deprecated now, and there is a schematic that migrates them.

### task
Finish `Applications`:

- while `loading()` is true, show only a `<p>` with **Loading…**;
- otherwise a `<ul>` with one `<li>` per application: its number, starting at 1, the company and the status, like **1. Orbit: applied**;
- with no applications, one `<li>` with **No applications yet**.

### hints
1. The outer question is loading or not. The list goes into the other branch, and the list block has its own branch for nothing.
2. Use an if block on the loading signal with an else. In it, a for block over the applications tracked by their id, with a name for the index, plus one. The empty branch comes after the for block's closing brace, inside the list element.

### why
`@empty` belongs to `@for`, so there is no second condition that has to agree with the first one.

## step track
title: Why track matters
kind: code
lang: typescript
check: script
minutes: 6

### concept
`track` is React's `key`, made compulsory. When the list changes, Angular compares the tracked values, and **moves** the DOM of an item it knows instead of building it again.

```html
@for (person of people(); track person.id) { … }
```

With `track $index` an item is known by its **position**. Take out the first row and Angular thinks the last one went away. It keeps the other rows' DOM and writes new text into it. What lives only in the DOM (typed text, the focus, a child component's own state) then sits beside the wrong item.

What to track:

- an **id**, whenever the items have one;
- the item itself (`track name`) for a list of unique strings;
- `$index` only for a list that never changes its order.

Tracking the **object** is a quiet mistake of its own: a refetch returns equal data in *new* objects, so every row is destroyed and built again.

### interview
track tells Angular which item is which between two versions of a list, like React's key. With an id it moves existing DOM and keeps focus and child state; with the index, state ends up on the wrong row after a sort or a delete; with the object, a refetch rebuilds everything, because the objects are new. So I track a stable id.

### task
Each row has a note field that is only in the DOM. Type a note for Orbit, press **Newest first**, and the note is suddenly beside another company. **Refresh** loads the same applications as new objects.

Fix the template so that a note stays with its company in both cases.

### hints
1. The rows are known by something that changes when the order changes. What stays the same for one application, also after a refresh?
2. Change only what the for block tracks. The object itself would survive the sorting, but not the refresh; use the application's id.

### why
Now a reorder moves the rows with everything in them, and a refresh reuses them all. The checks compared the DOM nodes themselves: they are the same objects as before.

## step defer
title: Load a heavy part later
kind: code
lang: typescript
check: script
minutes: 7

### concept
React has `lazy()` and `<Suspense>`. In Angular the template does it:

```html
@defer (on viewport; prefetch on idle) {
  <app-map [places]="places()" />
} @placeholder {
  <p>Map</p>
} @loading (after 100ms; minimum 500ms) {
  <app-spinner />
} @error {
  <p>The map could not be loaded.</p>
}
```

The compiler moves everything used **only** inside the block into its own JavaScript file, fetched when the trigger fires.

| Trigger | When |
|---|---|
| `on idle` (the default) | the browser has nothing to do |
| `on viewport` | the placeholder scrolls into view |
| `on interaction`, `on hover` | the user touches the placeholder, or an element you name: `on interaction(button)` |
| `on timer(2s)`, `on immediate` | after a time; at once |
| `when expression` | your own condition, once it is true |

Three things undo it silently. The component is also used **outside** a `@defer` in the same template or read in the class, it is **not in its own file**, or something else imports that file normally.

### interview
@defer lazy-loads a part of a template: the compiler puts the components used only inside it into their own chunk, and a trigger such as viewport, interaction or idle loads it. There are blocks for the placeholder, loading and error states. I use it for heavy things below the fold, such as charts, and I give the placeholder the same size to avoid a layout shift.

### task
`SalaryChart` is a heavy file, and today every visitor loads it. In `JobPage`:

- load it only when the visitor presses the **Show salaries** button;
- until then show a `<p class="hint">` with **Salaries are not loaded yet**.

The check watches when `salary-chart.ts` itself is loaded.

### hints
1. The chart goes into a block that waits. What starts it is the button, which is outside that block, so the trigger needs a name for the button.
2. Give the button a template reference variable. Wrap the chart in a defer block with an interaction trigger that names it, and put the hint into the placeholder block after it.

### why
The import at the top of the file is still there, but the compiler took it out of the main bundle, because `SalaryChart` is used only inside `@defer`. The checks saw the file load after the click and not before.
