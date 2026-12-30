---
id: native
title: Built-in widgets: details, dialog and template
order: 10
minutes: 16
interviewWeight: 2
topics: [html, dialog, details, template, accessibility, web components]
---

## concept
Accordions and modals are the two widgets every team rebuilds from divs, and gets wrong: no keyboard support, focus that escapes behind the modal, state that screen readers never hear. HTML has both built in.

## step details
title: An accordion without JavaScript
kind: code
lang: html
check: script
minutes: 5

### concept
`<details>` is a disclosure widget: its `<summary>` is always visible, and the rest shows only when it is open.

```html
<details name="faq" open>
  <summary>Can I apply to more than one job?</summary>
  <p>Yes. Each application is reviewed on its own.</p>
</details>
```

What the browser does for you:

- the `<summary>` is focusable, reacts to Enter and Space, and is announced as a button with its state ("collapsed" or "expanded");
- the **`open`** attribute is the state. You can set it in the HTML, read it in CSS (`details[open]`), and listen for the `toggle` event;
- closed content is found by the browser's **find in page**, which opens the section for the user. A `display: none` div is never found;
- several `<details>` with the same **`name`** form an exclusive group: opening one closes the others. That is an accordion with no script at all.

The `<summary>` must be the **first child** of its `<details>`.

### interview
The details element with a summary is a native disclosure widget: keyboard support, the expanded state for screen readers and find-in-page all come built in. The open attribute holds the state, and giving several details elements the same name makes them an exclusive accordion without JavaScript.

### task
This FAQ is three divs that a script shows and hides on click. Scripts don't run here, so nothing opens, and in a real page keyboard users could not open it either.

Rebuild it with `<details>` and `<summary>`:

- each of the three questions is the summary, its answer is a paragraph inside the same details;
- the first question starts open;
- only one answer is open at a time, without JavaScript.

Remove the `onclick` attributes and the inline `display: none`.

### hints
1. One details element per question. The question goes in the summary, which is the first child.
2. "Starts open" is a single attribute with no value on the first details element.
3. An exclusive group is made the same way as a group of radio buttons: the three elements share the value of one attribute.

## step dialog
title: A real modal dialog
kind: code
lang: html
check: script
minutes: 6

### concept
A modal built from divs has to do all of this by hand: move the focus in, keep Tab inside, close on Escape, make the page behind it inert, give the focus back when it closes. `<dialog>` does all of it:

```html
<button type="button" commandfor="confirm" command="show-modal">Delete</button>

<dialog id="confirm" aria-labelledby="confirm-title">
  <h2 id="confirm-title">Delete this draft?</h2>
  <form method="dialog">
    <button value="cancel">Cancel</button>
    <button value="delete">Delete</button>
  </form>
</dialog>
```

- **Opening it.** From JavaScript: `dialog.showModal()`. Without JavaScript: a button with `commandfor` (the dialog's id) and `command="show-modal"`, which current browsers support. In React you call `ref.current.showModal()` in an effect or a handler.
- **`showModal()` is not the `open` attribute.** Writing `<dialog open>` shows it as a plain box in the page: no backdrop, no focus trap, the page behind stays usable. Only `showModal()` makes it modal.
- **`<form method="dialog">`** closes the dialog when one of its buttons is pressed, and the button's `value` becomes `dialog.returnValue`. No handler needed.
- **Its name.** A dialog needs an accessible name, usually its heading through `aria-labelledby`.
- Style the dimmed page with `::backdrop`.

### interview
The dialog element opened with showModal gives a real modal: the focus moves in and is trapped, Escape closes it, the rest of the page becomes inert, and focus returns to the opener. A form with method dialog closes it and sets the return value. I name it with aria-labelledby pointing at its heading. The open attribute alone gives a non-modal dialog.

### task
This confirmation is a hidden div with div "buttons". Turn it into a native dialog:

- the box becomes a `<dialog>` with the id `confirm`, named by its title, which becomes a level 2 heading;
- "Keep it" and "Withdraw" become real buttons in a form that closes the dialog, with the values `keep` and `withdraw`;
- the "Withdraw application" button opens it **as a modal** without JavaScript;
- the dialog must start closed: don't write the `open` attribute.

When it works, press "Withdraw application" in the preview.

### hints
1. Three elements change their tag: the box, its title and the two buttons. The buttons also get a new parent.
2. A form closes its dialog when its method attribute has a special value: the name of the element it sits in.
3. The opener needs two attributes: one that names the id of the element it controls, and one that says which command to send. The command for a modal is show-modal.

## step template
title: Markup for later: template
kind: code
lang: html
check: script
minutes: 5

### concept
Sometimes a page needs markup that is **not shown yet**: a row to copy for each item that arrives from an API. The old trick was a hidden div. `<template>` is made for it:

```html
<template id="job-row">
  <li class="job">
    <h2 class="job-title"></h2>
    <img class="job-logo" alt="">
  </li>
</template>
```

```js
const row = document.querySelector('#job-row').content.cloneNode(true);
row.querySelector('.job-title').textContent = job.title;
list.append(row);
```

The content of a template is parsed, but it is **inert**:

| | hidden `<div>` | `<template>` |
|---|---|---|
| Images and scripts inside | load and run | don't |
| Found by `document.querySelector('.job')` | yes | no |
| Duplicate ids and form fields | part of the page | not part of the page |
| Rendered | no (but styled and laid out as `display: none`) | not at all |

The content lives in `template.content`, a `DocumentFragment`. You clone it for each use. Web components and frameworks such as Vue and Lit build on the same element; React builds its DOM from JavaScript instead, which is why you rarely see it in React code.

### interview
The template element holds markup that is parsed but inert: it is not rendered, its images do not load, its scripts do not run and querySelector does not find its content. I clone template.content for each item I need. A hidden div is not the same: its content is live, part of the DOM, and its resources load.

### task
This page keeps the markup for one job row in a `display: none` div. The row is part of the document: it is found by scripts, and its image is requested although nobody sees it.

Turn the hidden div into a `<template>` with the same id (`job-row`) and the same content. A template needs no inline style. The empty list `#jobs` stays as it is.

### hints
1. Only one element changes: the wrapper around the row.
2. The template does not need to be hidden by you. Its content is not rendered by definition.
