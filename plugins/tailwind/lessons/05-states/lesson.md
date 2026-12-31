---
id: states
title: State variants
order: 5
minutes: 21
interviewWeight: 3
topics: [tailwind css, hover, focus-visible, accessibility]
---

## step button
title: Every state of a button
kind: code
lang: html
check: script
minutes: 7

### concept
A state variant puts a pseudo-class on the rule:

| Class | CSS |
|---|---|
| `hover:bg-blue-500` | `:hover`, inside `@media (hover: hover)` |
| `focus-visible:outline-2` | `:focus-visible` (keyboard focus) |
| `active:scale-95` | `:active` (while pressed) |
| `disabled:opacity-50` | `:disabled` |
| `first:`, `odd:`, `last:` | `:first-child`, `:nth-child(odd)`, `:last-child` |

- `hover:` only applies on devices that can hover, so a tap on a phone doesn't leave a button stuck in its hover colour.
- Use `focus-visible:`, not `focus:`, for rings. `focus:` also shows after a mouse click.
- Variants stack, and read from the outside in: `dark:md:hover:underline`.
- An outline is `outline-2` with a colour and an offset. A **ring** (`ring-2 ring-sky-400`) looks similar and is a `box-shadow`. Outlines also show in Windows' high contrast mode, where shadows are removed, so they are the safer choice for focus.

### interview
State variants map to pseudo-classes: hover, focus-visible, active, disabled. In version 4 hover only applies where the device can hover, which avoids sticky hover on touch. For focus I use focus-visible with an outline, because an outline survives forced colours mode and a ring is only a box shadow.

### task
Give the button all its states:

- **hover**: background `blue-500`;
- **keyboard focus**: a visible outline or ring, at least 2px, and **not** on a mouse click;
- **pressed**: background `blue-700`;
- **disabled**: half transparent, with the cursor `not-allowed`, and no colour change on hover.

At rest it stays `blue-600`. There are two copies of the button, one of them disabled. Give both the same classes.

### hints
1. Each line of the task is one prefix. The disabled one needs two or three classes.
2. When a pressed button doesn't change, remember that it is hovered too. Look at the generated CSS to see which rule comes last.
3. A disabled button is still under the mouse. The hover style needs one more condition, or the disabled state needs its own background for hover. Variants can be stacked, and there is one for enabled controls.

## step parent
title: When something else is hovered or checked
kind: code
lang: html
check: script
minutes: 8

### concept
Sometimes the state is on one element and the style on another. CSS solves that with combinators, and Tailwind gives them names:

- **`group`**: mark an **ancestor** with `group`, then use `group-hover:underline` on anything inside it. It becomes a selector like `.group:hover .child`.
- **`peer`**: mark an **earlier sibling** with `peer`, then use `peer-checked:bg-blue-600` on a later one. It becomes `.peer:checked ~ .later`. CSS can only look forward, so the peer has to come first in the HTML.
- **`has-checked:`** and `has-[…]:` go the other way: a parent that reacts to something inside it, with `:has()`.
- With nested groups, name them: `group/card` and `group-hover/card:…`.

`group` and `peer` have no CSS of their own. They are only markers.

### interview
When the state is on another element, I mark it: group on an ancestor, peer on an earlier sibling, and the child uses group-hover or peer-checked. They compile to a descendant and a general sibling selector, so a peer has to come before the element it styles. For a parent that reacts to its child there is the has variant.

### task
**The card.** The whole card is a link. When it is **hovered**, its title gets an underline and the arrow moves 0.25rem to the right (`translate-x-1`). At rest neither happens.

**The switch.** The checkbox is visually hidden, and the two spans after it draw a switch. When the checkbox is **checked**, the track (`#track`) turns `blue-600`, and the knob (`#knob`) moves 1.25rem to the right.

### hints
1. For the card, mark the element that is hovered and put the reaction on the two elements inside it.
2. For the switch, look at the order in the HTML: the checkbox comes first and the track and the knob are its siblings.
3. Twenty pixels are five steps of the spacing scale, for a movement as well.

## step aria
title: Style what is already true
kind: code
lang: html
check: script
minutes: 6

### concept
A selected tab, an open menu or an invalid field already says so in its attributes, for screen readers. Style **that attribute** and the look can never disagree with the meaning:

| Class | Selector |
|---|---|
| `aria-selected:text-white` | `[aria-selected="true"]` |
| `aria-expanded:bg-slate-800` | `[aria-expanded="true"]` |
| `aria-[current=page]:font-bold` | `[aria-current="page"]` |
| `data-[state=open]:rotate-180` | `[data-state="open"]` |
| `data-active:font-bold` | `[data-active]` (the attribute is there) |
| `open:bg-slate-900` | `[open]`, for `details` and `dialog` |

Libraries such as Radix and Headless UI put `data-state` or `data-open` on their elements exactly for this. They work with `group-` and `peer-` too: `group-aria-expanded:rotate-180`.

### interview
I style from attributes that carry the state already, such as aria-selected, aria-expanded or data-state, instead of adding a second active class in JavaScript. There is one source of truth, so a tab can't look selected while a screen reader hears that it isn't.

### task
The tabs and the menu button already have correct attributes, and nothing shows it. Script would change only those attributes, never a class.

- The **selected tab**: text `white` and a 2px bottom border in `sky-400`. The other tabs keep `slate-400` text and a transparent border.
- The **chevron** (`#chevron`) in the menu button is turned by 180 degrees while the button is **expanded**.

Give all three tabs the same classes.

### hints
1. The tabs say which one is selected in an attribute. There is a variant with that name.
2. The transparent border must be there on every tab, or the text jumps when a tab is selected. Only its colour changes.
3. The attribute is on the button and the chevron is inside it. You did that with hover in the step before.
