---
id: components
title: Components, conflicts and @apply
order: 10
minutes: 19
interviewWeight: 3
topics: [tailwind css, components, tailwind-merge, class order]
---

## step order
title: Two classes, one property
kind: predict
minutes: 5
answer: 2

### concept
`class="p-2 p-6"` sets the padding twice, with the same specificity. In CSS the **later rule in the style sheet** wins. The order inside the `class` attribute means nothing.

And you don't control the order in the style sheet: Tailwind sorts the rules. Broad properties come before narrow ones (`p-*`, then `px-*`, then `pl-*`), so `p-4 pl-8` works as you would hope. Rules with a variant come after rules without. Within one utility the order is by value, so `p-6` is after `p-2`, always.

So a conflict has a winner, but it is not the one you wrote last. This is why overriding a component from outside is unreliable:

```jsx
<Card className="p-2" />     // the card itself has p-6: p-6 wins
<Card className="p-8" />     // p-8 wins, by luck
```

Ways out:

- **Design it away.** Give the component a prop (`size="small"`) that picks one of the two classes, so only one is ever there. This is the best answer.
- **`tailwind-merge`**: a function that knows which utilities conflict and keeps the last one in the string. Often wrapped with `clsx` in a helper called `cn`.
- `p-2!` adds `!important`. It works once and is hard to override again.

### interview
When two utilities set the same property, the one later in the generated CSS wins, and the order in the class attribute doesn't matter. So passing className to override a component is unreliable. I prefer props that choose between complete sets of classes, so a conflict can't happen. When a component must accept overrides, I use tailwind-merge, which removes the earlier of two conflicting utilities.

### prompt
A `Button` has the classes `rounded-lg px-4 py-2` and adds the caller's `className` at the end. The caller passes `px-2`. The result is `class="rounded-lg px-4 py-2 px-2"`. What is the horizontal padding?

### choices
1. 0.5rem, because `px-2` comes last in the attribute
2. 1.5rem, because the two values are added
3. 1rem, because `px-4` comes after `px-2` in the generated CSS
4. None: conflicting classes cancel each other

### why
Both are one class, so the specificity is equal and the later rule in the style sheet wins. Tailwind sorts these by value, so `px-4` comes after `px-2`. A caller who passed `px-8` would have got what they wanted, which is why this bug is often noticed late.

## step variants
title: A button with variants
kind: code
lang: javascript
check: script
minutes: 9

### concept
The answer to long class lists is not a new class in CSS. It is a **component**: the list exists once, and the rest of the app uses `<Button variant="danger">`.

A component with options is a few lookups:

```js
const TONES = { info: 'bg-sky-900 text-sky-100', warning: 'bg-amber-900 text-amber-100' };
const noteClass = ({ tone = 'info' } = {}) => `rounded-lg p-4 ${TONES[tone]}`;
```

- What every version shares goes in the **base**.
- What differs goes in the lookup, **and only there**. If the base has a padding and a size has one too, you are back at the conflict from the step before.
- All names are complete, so the scanner finds them.

The library `class-variance-authority` (`cva`) is this pattern with types. shadcn/ui is built on it.

### interview
I extract a component, not a CSS class. It has base classes and a lookup per option, variant and size, and every property is decided in exactly one place, so classes never conflict. The names are complete strings, so Tailwind finds them. With TypeScript the keys of the lookup give me the prop types for free, and cva is the library for the same idea.

### task
The preview shows the **design**: four buttons, drawn with plain CSS. `buttonClass` should return utilities that give the same result. Its base has mistakes that fight with the options.

- Every button: weight 500, white text, radius 0.5rem.
- `variant`: `primary` (the default) is `blue-600`, `danger` is `red-700`.
- `size`: `md` (the default) has 1rem and 0.5rem of padding and 1rem text; `sm` has 0.75rem and 0.25rem of padding and 0.875rem text.
- `className` is added at the end, for layout such as a margin.
- No button gets two classes for the same property.

### hints
1. For each property, ask which part decides it: every button, the variant, or the size. It belongs in that part only.
2. The base sets a background, a padding and a text size, and each option sets them again. Some of those conflicts are won by the base.
3. When no className is passed, the result should not contain the word undefined.

## step apply
title: Why @apply is not the answer
kind: predict
minutes: 5
answer: 0

### concept
`@apply` copies utilities into a class of your own:

```css
.btn { @apply rounded-lg bg-blue-600 px-4 py-2; }
```

It looks like the clean solution, and even its authors advise against it for this:

- You invent names again and jump between files again, which is what utilities removed.
- The declarations are copied into the output for each class that uses them, so the CSS grows again.
- `.btn` gives you the look only. A component also carries the element, its attributes and its behaviour.

It is fine for markup you can't touch: a third-party date picker, or HTML from a CMS. Inside a plain CSS file you can also just write the CSS, and use tokens with `var(--color-blue-600)`.

In version 4 there is one more trap. A `<style>` block in a Vue or Svelte file and a CSS module are compiled **on their own**. They don't know your theme.

### interview
I avoid @apply for components. It brings back invented class names and growing CSS, and a real component carries markup and behaviour as well. I use it for markup I can't change, such as a third-party widget. In version 4 a separate style block needs @reference to know the theme, and often plain CSS with the theme's variables is simpler.

### prompt
In a Vue component, `<style scoped> .price { @apply text-brand; } </style>` fails with "Cannot apply unknown utility class `text-brand`". The colour is in the `@theme` block of `app.css`, and `text-brand` works in every template. What is the reason?

### choices
1. The style block is compiled separately and doesn't know the theme: it needs `@reference "../app.css"`, or `color: var(--color-brand)`
2. `@apply` was removed in version 4
3. `@apply` only works with classes that are used in a template too
4. Scoped styles can't use custom properties

### why
Each style block and CSS module is its own compilation. `@reference` gives it the theme and your utilities without adding their CSS a second time. The variable `--color-brand` is a normal custom property on the page, so `var()` needs nothing at all. `@apply` still exists in version 4.
