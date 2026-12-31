---
id: forms
title: Forms: labels, input types and groups
order: 5
minutes: 16
interviewWeight: 3
topics: [html, forms, labels, input types, autocomplete, accessibility]
---

## concept
In React you usually reach for a form library. Underneath, the browser already gives you labels, keyboards, autofill and validation for free, if the HTML is right. Interviewers ask about this layer because most accessibility bugs in real apps are form bugs.

## step labels
title: Every field has a label
kind: code
lang: html
check: script
minutes: 5

### concept
A form control needs a **name** that assistive technology can read. The right way is a `<label>`:

```html
<!-- 1. for + id -->
<label for="email">Email</label>
<input id="email" type="email">

<!-- 2. wrapping -->
<label>Email <input type="email"></label>
```

Both connect the text to the field. That gives you three things at once:

- a screen reader says "Email, edit text" instead of just "edit text";
- **clicking the label focuses the field** (and toggles a checkbox), which makes small targets easy to hit;
- voice control users can say "click Email".

**A placeholder is not a label.** It disappears as soon as you type, its default colour often fails contrast, and it is not announced reliably. Use it only for an example of the format (`name@example.com`), next to a real label.

`aria-label` is for controls with no visible text (a search field with only an icon). When there is visible text, use `<label>`.

### interview
Every form control needs an accessible name, and the first choice is a label element, linked with for and id or wrapped around the control. That also makes the label clickable. A placeholder is not a label because it disappears when you type and is not announced reliably. I use aria-label only when there is no visible text.

### task
This sign-up form has four fields and no working label:

- "Full name" is plain text next to its input;
- the email field only has a placeholder;
- the password's `<label>` points at an id that does not exist;
- the newsletter checkbox has text beside it that is not connected to it.

Give every field a real `<label>` (Full name, Email, Password, and one for the checkbox that mentions the newsletter). You may keep the email placeholder as an example.

### hints
1. Click each piece of text in the preview. When the text is a working label, the click moves the focus into its field.
2. The value of the for attribute must be exactly the id of the field it names. Check the password field's id.
3. The simplest fix for a checkbox is to put the checkbox and its text inside one label element.

## step input-types
title: The right type and autocomplete
kind: code
lang: html
check: script
minutes: 6

### concept
`<input>` without a `type` is a text field. The right `type` costs nothing and gives you:

| `type` | What you get |
|---|---|
| `email` | an @ keyboard on phones, built-in format validation |
| `tel` | the phone keypad |
| `url` | a keyboard with `/` and `.com`, format validation |
| `number` | a numeric keypad, `min`, `max` and `step` (for amounts, **not** for phone or card numbers) |
| `date` | the system's date picker |
| `password` | hidden characters, and the password manager |

**`autocomplete`** tells the browser what a field **means**, so it can fill it in from saved data. This is a WCAG requirement for fields about the user (1.3.5), not just a convenience:

```html
<input type="text" autocomplete="name">
<input type="email" autocomplete="email">
<input type="tel" autocomplete="tel">
<input type="password" autocomplete="new-password">      <!-- sign-up -->
<input type="password" autocomplete="current-password">  <!-- log in -->
```

`new-password` lets the password manager suggest a strong password; `current-password` makes it offer the saved one. Never use `autocomplete="off"` on a login form: it fights password managers and helps nobody.

### interview
I pick the input type for what the field holds, because it changes the phone keyboard and adds free validation: email, tel, url, number, date. I add autocomplete tokens like name, email, tel and new-password so browsers and password managers can fill the form, which is also a WCAG requirement for personal data.

### task
Every field on this profile form is `type="text"`, and none can be autofilled. Fix them:

- email: the email type, autofilled as an email;
- phone: the telephone type, autofilled as a telephone number;
- portfolio: the URL type, autofilled as a URL;
- years of experience: a number from 0 to 50;
- date of birth: the date picker, autofilled as a birthday (`bday`);
- new password: hidden characters, and the password manager should offer to create one;
- the name field already has the right type: let it be autofilled as a name.

### hints
1. Read the table in the lesson: each field has a type with the same or a similar name as what it holds.
2. The autocomplete values are words: name, email, tel, url, bday. For a sign-up password the word says that the password is new.
3. The limits of a number field are attributes too: the smallest and the largest allowed value.

## step groups
title: Group related controls
kind: code
lang: html
check: script
minutes: 5

### concept
Three radio buttons labelled "Remote", "Hybrid" and "Office" are meaningless without their question. The question is not the label of any single radio: it is the name of the **group**. That is what `<fieldset>` and `<legend>` are for:

```html
<fieldset>
  <legend>Where do you want to work?</legend>
  <label><input type="radio" name="place" value="remote"> Remote</label>
  <label><input type="radio" name="place" value="hybrid"> Hybrid</label>
</fieldset>
```

A screen reader then says "Where do you want to work, group. Remote, radio button, 1 of 2".

- Radios that belong together share the same **`name`**. That is what makes them exclusive and lets the arrow keys move between them. Each has its own `value`.
- Checkboxes for one question go in a fieldset too.
- A `<select>` needs a label like any other field. Its first option can be an empty "Choose…" so nothing is picked by accident.
- `disabled` on a `<fieldset>` disables everything inside it at once.

### interview
I group related controls with fieldset and legend, so the legend is announced as the group's name: that is how a set of radio buttons gets its question. Radios in one group share a name attribute, which makes them exclusive and gives arrow-key navigation. Each control still has its own label.

### task
This "Job preferences" form asks two questions with loose controls:

- "Where do you want to work?" is a paragraph above three radios, and each radio has a different `name`, so you can select all three. Make it one group named by its question, where only one answer can be chosen. Each radio needs its own label.
- "Which skills do you have?" is a paragraph above three checkboxes. Make it a second group named by its question, and label each checkbox.
- The notice-period `<select>` has no label: give it one ("Notice period").

### hints
1. The question of a group is not a paragraph: it is the legend, the first child of the element that wraps the group.
2. Try the radios in the preview: can you select more than one? What do exclusive radios have in common?
3. A label for a select works exactly like a label for an input.
