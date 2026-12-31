# Tailwind CSS interview questions

Short model answers. Say them in your own words, and only claim what you have done: practising in this lab is not the same as shipping Tailwind in a product, and saying "I practised version 4, my production CSS was hand-written" is a good answer. The questions marked "Scenario" are the kind a senior interviewer asks to see how you think.

### 1. What is utility-first CSS, and why would you use it?
Instead of inventing a class per component and writing its CSS in another file, I combine small classes that each set one thing, such as `flex`, `p-4` and `text-sm`. The styles sit on the element, so changing one element can't break another page, and the CSS file stops growing because the same utilities are reused. The values come from a scale, which keeps a team consistent.

### 2. What are the disadvantages of Tailwind?
Class lists get long and make markup harder to read and review. It needs components, or the same list is copied around. There is a build step and a vocabulary to learn. And it only works where I control the markup, so HTML from a CMS or a third-party widget needs normal CSS.

### 3. How is it different from inline styles?
An inline style can't have media queries, hover, focus or dark mode, accepts any value, and beats everything in the cascade. Utilities can take all of those as variants, are limited to a scale, and are normal rules in a style sheet that is cached.

### 4. What does `md:flex` compile to, and what does mobile first mean here?
To `display: flex` inside a media query for 48rem and wider. All breakpoints are minimum widths, so a class without a prefix applies everywhere, including phones, and a prefix adds something from that width up. `sm:` doesn't mean small screens, it means from 640 pixels.

### 5. Scenario: a colleague's menu button should only show on phones. They wrote `hidden sm:block`, and it shows everywhere except on phones. What do you explain?
Prefixes are minimum widths. `hidden` applies to every width, and `sm:block` shows the button from 640 pixels up, so it is the wrong way round. It has to be visible by default and hidden from the breakpoint: `sm:hidden`. I would also show the generated CSS, because then the rule is obvious.

### 6. How does Tailwind know which CSS to generate?
It scans the source files as plain text, collects every word that could be a class name, and generates CSS for the ones it knows. It doesn't run or parse my code. Version 4 finds the files by itself and skips what git ignores; in version 3 I had to list them under `content`.

### 7. Scenario: a badge is green in development but has no colour in production. The class is `bg-${color}-600`. What happened?
The full name never appears in a source file, so Tailwind never generated it. In development it worked by accident, for example because another file contained `bg-green-600`, or because a class had been generated earlier in the session. I replace the string with a lookup object of complete class names, and use a safelist only when the names really come from outside the code.

### 8. Scenario: users can pick any hex colour for a label. How do you style that?
No generated class can cover every colour. I put the value in a CSS variable in the style attribute, `style="--label: #a3e635"`, and use one utility that reads it, `bg-(--label)`. I also compute whether the text on it should be dark or light, so it stays readable.

### 9. What is `@theme`, and how is it different from `:root`?
In version 4 `@theme` holds the design tokens, and each one creates utilities: `--color-brand` gives `bg-brand` and `text-brand`, `--breakpoint-tab` gives `tab:`. A variable in a plain `:root` rule is only a CSS variable and creates nothing. Theme variables end up on `:root` as well, so my own CSS can read them.

### 10. What does `@theme inline` do?
It writes the token's value into the utility instead of a reference to the token. That matters when a token points to another variable, such as `--color-surface: var(--surface)`. With `inline` the browser resolves `--surface` on the element, so a part of the page with its own theme works. Without it, the value was already resolved on the root.

### 11. How do you implement dark mode?
By default `dark:` follows the system through `prefers-color-scheme`. For a switch in the app I redefine the variant with `@custom-variant` so it follows a class or a data attribute on `<html>`, and I set that attribute in a small script in the head to avoid a flash. In a larger app I prefer semantic tokens like `bg-surface` whose values change with the theme, so components need no `dark:` classes.

### 12. What changed from version 3 to version 4?
Configuration moved from `tailwind.config.js` to CSS: `@import "tailwindcss"`, `@theme`, `@utility` and `@custom-variant`. Files are detected automatically, the engine is much faster, and container queries are built in. Some names changed meaning: `shadow-sm` became `shadow-xs`, `ring` went from 3 pixels to 1, and borders default to the current colour. It needs modern browsers: Safari 16.4, Chrome 111, Firefox 128.

### 13. Scenario: you join a project with a `tailwind.config.js` and are asked to upgrade it to version 4. How do you do it?
First I check that the product's browsers are supported. Then I run the official upgrade tool on a branch, which moves the config into CSS and renames classes, and I read the diff. If a large JavaScript plugin can't be replaced yet, I keep the config with `@config` as a bridge. Finally I compare screenshots of the main pages in both themes, because a class that changed its meaning throws no error, and I search for class names that come from a database.

### 14. Two classes on one element set the same property. Which one wins?
The one that comes later in the generated style sheet, because both have the same specificity. The order in the `class` attribute doesn't matter. Tailwind sorts the rules itself, so `p-6` beats `p-2` however I write them.

### 15. Scenario: a caller passes `className="px-2"` to your Button, and nothing changes. Why, and what do you do?
The button has `px-4`, which comes after `px-2` in the generated CSS, so it wins. I would rather not let callers override single properties: a `size` prop chooses between complete sets of classes, so the two never meet. If overrides must be possible, I merge with `tailwind-merge`, which removes the earlier of two conflicting utilities.

### 16. How do you avoid repeating the same twenty classes?
By extracting a component, not a CSS class. The component has base classes and a lookup per option, such as variant and size, with complete class names. For small repetition in one file a loop or a constant is enough. A library such as `class-variance-authority` does the lookup part with types.

### 17. When would you use `@apply`?
Rarely: for markup I can't add classes to, such as a third-party date picker. For my own components it brings back what utilities removed, invented names and CSS that grows. In a separate style block or CSS module in version 4 it also needs `@reference` to know the theme, and there plain CSS with `var(--color-brand)` is often simpler.

### 18. When is an arbitrary value fine, and when is it a smell?
It is fine for real one-off CSS that has no name, like `grid-cols-[repeat(auto-fit,minmax(14rem,1fr))]`. It is a smell when it bypasses the scale, like `p-[13px]`, or when the same value appears twice, like a brand colour. Then it should be a token in the theme.

### 19. How do you style a child when its parent is hovered, or an element depending on a sibling?
I mark the parent with `group` and use `group-hover:` on the child, or mark an earlier sibling with `peer` and use `peer-checked:` on the later one. They compile to a descendant and a general sibling selector, so a peer must come first in the HTML. For the other direction, a parent that reacts to its content, there is `has-*`.

### 20. How do you keep a Tailwind interface accessible?
I never remove an outline without a `focus-visible:` replacement, give icon buttons a name with `sr-only` text or `aria-label`, and check the contrast instead of trusting a shade. I style states from ARIA attributes, such as `aria-selected:` and `aria-invalid:`, so the look and what a screen reader hears can't differ, and I put movement behind `motion-safe:`.

### 21. Scenario: a reviewer says "this is unreadable" about a line with thirty classes. What do you answer?
I agree that it is hard to read, and look at why. If the list repeats, it should be a component. If it holds several states and sizes, a lookup by variant splits it into named parts. The official Prettier plugin sorts the classes, so at least the order is always the same. If it is one element with a genuinely complex look, thirty classes are about as long as the CSS would have been.

### 22. Media queries or container queries in Tailwind?
`md:` asks about the window, `@md:` about the nearest ancestor marked with `@container`. I use the first for the page layout and the second for components that appear in wide and narrow places on the same screen.

### 23. Tailwind or Bootstrap?
Bootstrap ships finished components with a look and JavaScript, which is quick for a standard admin page and costs time when the design is custom. Tailwind ships utilities without a look, so a custom design is direct, but I build or choose the components myself. In an existing Bootstrap project I would not mix in Tailwind just because I prefer it.

### 24. Scenario: you have to move a Bootstrap project to Tailwind. What are the risks?
Both use names like `mb-3` and `p-3` with different values, and both have a reset, so running them together changes pages by accident. I would go page by page, give Tailwind's classes a prefix while both are loaded, and replace Bootstrap's JavaScript components, like modals and dropdowns, on purpose, because Tailwind has none. The twelve-column rows become CSS grids on the parent.

### 25. Does Tailwind make the CSS smaller?
Usually, in a large app. Only the utilities that are used are generated, and a new page mostly reuses existing ones, so the file grows slowly. The HTML gets longer, but repeated class names compress well. On a one-page site the difference doesn't matter, so I wouldn't choose it for the file size alone.
