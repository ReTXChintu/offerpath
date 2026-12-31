---
id: project
title: Project: an accessible job application form
order: 11
minutes: 30
interviewWeight: 3
project: true
topics: [html, forms, accessibility, semantic html, validation]
---

## concept
A take-home task or a live coding round often asks for exactly this: "build an application form". The marks are in the details you have practised: the skeleton, landmarks, labels, input types, native validation, groups, real buttons.

You build one page in three steps. Each step starts from the result of the one before, and nothing here is new: if a check stays red, the lesson it comes from is named in the hints.

## step page
title: The page around the form
kind: code
lang: html
check: script
minutes: 8

### concept
Start with the frame, before any field: the document skeleton, the landmarks, one heading, and the form's two sections. Getting this right first means every later element has a correct place to go.

### interview
I start a page from its structure: doctype, language, charset and viewport, then landmarks and one h1. For a longer form I split the fields into fieldsets with legends, so each group is announced with its name.

### task
Turn this div soup into the frame of the application page:

- the skeleton: doctype, English as the language, UTF-8 first in the head, the viewport meta, and a title that contains "Apply" and "Full-stack developer";
- the top bar is the page's banner, the bottom bar its footer, and the middle its one main area;
- "Apply: Full-stack developer" is the page's only level 1 heading;
- inside the form, the two groups become fieldsets named "Your details" and "The role".

### hints
1. This is lesson 1 (the skeleton, landmarks, headings) and the fieldset step of lesson 5.
2. The class names tell you which landmark each div should be: top, content, bottom.
3. A group's title is not a div: it is the first child of the fieldset, and it gives the group its name.

## step fields
title: The fields
kind: code
lang: html
check: script
minutes: 12

### concept
Now the fields. For each one, ask the same five questions:

1. What is its **label**?
2. Which **type** fits what it holds?
3. Can the browser **autofill** it?
4. Which **rules** can the browser check for me?
5. Is there a **hint** the user should hear with the field?

### interview
For every field I decide the label, the input type, the autocomplete token and the native constraints, and I connect any hint with aria-describedby. That gives the right keyboard on phones, autofill, and validation before I write any JavaScript.

### task
The fields are in place, but they are bare inputs next to loose text. Finish them:

- **Labels**: every one of the seven fields gets a real label, with the text that now stands beside it.
- **Types**: email, phone and the portfolio link get their own types. The years of experience are a number from 0 to 40.
- **Autofill**: name, email, phone and the portfolio (`url`).
- **Required**: name, email, years of experience and the resume. The phone and the portfolio stay optional.
- **Resume**: only PDF files can be picked.
- **Why this role?**: at most 600 characters, and the note "Up to 600 characters." is read with the field. Give the note the id `note-hint`.

### hints
1. Labels are lesson 5, step 1. Types and autocomplete are step 2 of the same lesson.
2. The rules are lesson 6, step 1. A file input limits what can be picked with an attribute that takes a file extension or a MIME type.
3. Connecting a hint to its field is lesson 6, step 3: the field points at the hint's id.

## step finish
title: Choices, consent and buttons
kind: code
lang: html
check: script
minutes: 10

### concept
The last part is where div habits come back: a row of clickable divs for the buttons, loose radios, a "show more" text with a click handler. Replace each with the element made for it, then read the page the way a screen reader would: every control has a name, the Tab key reaches all of them in order, and exactly one button sends the form.

### interview
Before I call a form done I tab through it: every control must be reachable in reading order and announce a name, groups announce their question, and exactly one button submits. Anything that needed a click handler on a div becomes a button, or a native widget like details.

### task
Finish the bottom of the form:

- "How do you want to work?" and its three radios become one group named by the question, where only one answer can be chosen, and each radio has its label;
- the consent checkbox gets its label (the sentence beside it) and must be ticked;
- "Why do we ask for your phone number?" becomes a native disclosure widget, with the explanation inside, closed at first;
- "Cancel" becomes a button that does not submit, and "Send application" the form's one submit button.

No `onclick` and no inline `display: none` may remain.

### hints
1. Groups of radios are lesson 5, step 3. The disclosure widget is lesson 10, step 1.
2. Button types are lesson 6, step 2. Which type does a button inside a form have when it says none?
3. Tab through the preview at the end. Every stop should be a real control with a name.
