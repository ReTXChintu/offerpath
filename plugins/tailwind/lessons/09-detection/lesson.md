---
id: detection
title: How Tailwind finds your classes
order: 9
minutes: 14
interviewWeight: 3
topics: [tailwind css, class detection, build]
---

## step strings
title: The class that was never written
kind: code
lang: javascript
check: script
minutes: 8

### concept
Tailwind doesn't run your code and doesn't parse it. It reads your files as **plain text**, picks out every word that could be a class name, and makes CSS for the ones it knows. That is why it works with any language, and why it is fast.

It is also the reason for the most famous Tailwind bug:

```js
// The text "text-xl" is nowhere in this file:
const classes = `text-${size}`;
```

The scanner sees `text-` and `size`, and neither is a class. The browser gets `class="text-xl"`, but there is no CSS for it.

What makes it nasty: it often **works on your machine**, because `text-xl` is written out somewhere else in the project. Then someone deletes that other place.

The rule: **every class name must appear complete, somewhere in a file that is scanned.** So map a value to full names:

```js
const SIZES = { small: 'text-sm', large: 'text-xl' };
```

### interview
Tailwind scans source files as plain text and generates CSS for complete class names it finds. A name built from pieces, such as bg, a variable and 600, never appears in the text, so its CSS is missing, and it may only seem to work because another file contains the full name. I map props to complete class strings in an object, which is also easier to read and to type.

### task
`component.js` returns the classes of a status badge. The server used it to make `index.html` (a tab to read), so the HTML has the right names. But the badges have no colour, because Tailwind only scans `component.js`.

Rewrite `badgeClass` so that Tailwind finds every class. It must return the same look for each status:

- `paid`: `green-700`, `pending`: `amber-700`, `failed`: `red-700`;
- any other status: `slate-700`.

### hints
1. Search the file for the full name of the green background class. If you can't find it, the scanner can't either.
2. Put the complete class name in the object, instead of only the colour's name.
3. The fallback needs its full name too.

## step sources
title: Classes that live somewhere else
kind: code
lang: css
check: script
minutes: 6

### concept
By default version 4 scans every text file in the project, except what `.gitignore` lists (so also not `node_modules`), CSS files, and binary files. Two situations need help:

**A package with Tailwind classes.** Your company's UI package is in `node_modules`, so it is skipped. Name it, with a path relative to the CSS file:

```css
@source "../node_modules/@acme/charts";
```

**Classes that are in no file at all**, because they come from a database or a CMS. List them inline, with braces for several at once:

```css
@source inline("text-{left,right}");
@source inline("{hover:,}underline");
```

In version 3 this list was called `safelist`.

Keep that list short, since every entry is shipped whether it is used or not. When people can pick **any** colour, no list is long enough: put the value in a custom property, `style="--tag: #a3e635"`, and use one class that reads it, `bg-(--tag)`.

### interview
Version 4 finds files by itself and skips what git ignores, so a UI package in node_modules has to be named with @source. Classes that only exist in a database are safelisted with an inline source. For values a user can choose freely, I don't generate classes at all. I set a CSS variable in the style attribute and use one utility that reads it.

### task
The page (`index.html`) is what the browser receives. It is not a source file, and neither of these is found yet:

- the **card** comes from a UI package. Its classes are in `../node_modules/@acme/ui/panel.js`, seen from the CSS file (open the `panel.js` tab);
- the **banner's** class comes from a CMS. Editors can choose `bg-green-700`, `bg-amber-700` or `bg-red-700`.

Add what is missing to `styles.css`. All three banner colours must work, not only the one on the page. Leave `source(none)` in place: this project lists its sources itself.

### hints
1. You need two lines of the same at-rule. One takes a path, the other a list of names.
2. The three banner classes differ in one word, and braces can hold the alternatives.
