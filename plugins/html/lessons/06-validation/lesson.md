---
id: validation
title: Native validation, buttons and error messages
order: 6
minutes: 15
interviewWeight: 3
topics: [html, forms, validation, accessibility, buttons]
---

## step constraints
title: Let the browser validate
kind: code
lang: html
check: script
minutes: 6

### concept
Before you write a single line of validation code, the browser can already refuse a wrong value. You describe the rule in HTML:

| Attribute | Rule |
|---|---|
| `required` | must not be empty (a checkbox must be ticked) |
| `type="email"`, `type="url"` | must look like an email address or a URL |
| `minlength`, `maxlength` | length of the text |
| `min`, `max`, `step` | range of a number or a date |
| `pattern="[A-Z]{3}-[0-9]{4}"` | a regular expression that the **whole** value must match |

When the user submits, the browser focuses the first invalid field and shows a message in their language. In CSS you can style the states with `:invalid`, `:valid` and `:user-invalid` (which waits until the user has touched the field).

Things to say in an interview:

- **Client-side validation is for the user, not for security.** Anyone can send a request without your form. The server validates again, always.
- With `pattern`, describe the expected format in visible text. The browser's own message is only "Please match the requested format".
- `minlength` and `maxlength` only judge what the **user typed**. A value your code sets is never "too short", which surprises people in tests.
- `novalidate` on the `<form>` turns the built-in messages off when you want to show your own. The constraints still work from JavaScript (`checkValidity()`, `validity.valueMissing`…), which is what form libraries build on.

Try it in the preview: press the button with the fields empty.

### interview
HTML has built-in constraints: required, type, minlength and maxlength, min and max, and pattern. The browser blocks submission, focuses the first invalid field and shows a message, and I can style the states with the invalid and user-invalid pseudo-classes. It improves the experience but is not security: the server must validate everything again.

### task
This application form accepts anything. Add the rules in HTML only:

- name: required, at least 2 characters;
- email: required (it is already `type="email"`);
- employee referral code: optional, but when filled it must be three capital letters, a dash and four digits, like `REF-2026`;
- expected salary: required, a number from 3 to 100 (LPA);
- the consent checkbox must be ticked.

The checks type values into your form and ask the browser whether each field is valid.

### hints
1. One attribute, with no value, makes a field mandatory. It works on checkboxes too.
2. The shortest allowed text and the smallest and largest allowed number are each one attribute.
3. For the code, write a regular expression in the pattern attribute: three characters from A to Z, a literal dash, four characters from 0 to 9. The browser adds the anchors for you.

## step buttons
title: A button's type decides what it does
kind: code
lang: html
check: script
minutes: 4

### concept
Inside a `<form>`, a `<button>` has three possible types:

| `type` | What a click does |
|---|---|
| `submit` | validates and submits the form. **This is the default.** |
| `button` | nothing by itself: it is for your JavaScript |
| `reset` | sets every field back to its initial value |

That default is a classic bug. You add a "Show password" or "Add another" or "Cancel" button inside a form, forget the type, and one click submits the form. In React it shows up as an `onSubmit` that fires when it should not.

So: **every button inside a form says its type.** One of them is the submit button, and pressing Enter in a field triggers it.

Two more attributes belong on submit buttons:

- `formnovalidate` submits **without** validation, for "Save draft".
- `formaction` and `formmethod` send the form somewhere else for that one button.

Avoid `type="reset"`: people hit it by accident and lose everything they typed.

### interview
A button inside a form is a submit button by default, so any button that should not submit needs type button. Otherwise a toggle or cancel button submits the form. I keep one submit button per form, which Enter triggers, and I use formnovalidate for actions like saving a draft that should skip validation.

### task
This form has four buttons and none says its type, so every one of them submits:

- "Show password" and "Cancel" must not submit the form;
- "Save draft" submits, but must skip validation;
- "Create account" is the one real submit button: say so explicitly.

The "Clear form" reset button is a trap for users: remove it.

### hints
1. What is the type of a button that does not say its type? Which two buttons must not have that behaviour?
2. Skipping validation for one button is an attribute on that button, not on the form.
3. After your change exactly two buttons can submit: the draft and the real one.

## step messages
title: Help text and errors a screen reader hears
kind: code
lang: html
check: script
minutes: 5

### concept
A label names a field. Often there is more to say: a hint ("at least 12 characters") or an error ("That email is already registered"). If that text only sits near the field, a screen reader user never hears it while typing. Connect it:

```html
<label for="pw">Password</label>
<input id="pw" type="password"
       aria-describedby="pw-hint pw-error"
       aria-invalid="true">
<p id="pw-hint">At least 12 characters.</p>
<p id="pw-error">Error: the password is too short.</p>
```

- **`aria-describedby`** takes one or more ids. Their text is read after the label: "Password, edit text, invalid entry. At least 12 characters. Error: the password is too short."
- **`aria-invalid="true"`** marks the field as failed. Set it only after validation, never on an empty form.
- **Don't use colour alone.** Red text is invisible to many people. Put a word ("Error:") or an icon with alt text in the message.
- A message that appears while the user is on the page should be announced by itself: put it in a container with `role="alert"` (or `aria-live="polite"`) that exists from the start.

This is one of the places where ARIA is the right tool: HTML has no element that means "this text describes that field".

### interview
I connect hints and error messages to their field with aria-describedby, so a screen reader reads them after the label, and I set aria-invalid on fields that failed validation. Errors never rely on colour alone, and a message that appears dynamically goes in a live region such as role alert so it is announced.

### task
This form came back from the server with one error. Sighted users see a hint and a red message; a screen reader user hears neither. Connect them:

- the password hint ("At least 12 characters…") describes the password field;
- the email error describes the email field, and the email field is marked as invalid;
- the error must not depend on its colour: start its text with "Error:";
- put the error in a live region so it is announced when it appears.

Give the hint and the error ids of your choice.

### hints
1. The describing text needs an id, and the field needs an attribute whose value is that id.
2. Only the email field failed. The attribute that marks a failed field takes the value true.
3. For the announcement, a role on the error's element is enough. The role's name is what a browser shows for urgent messages.
