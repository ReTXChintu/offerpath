---
id: access
title: Accessible with utilities
order: 11
minutes: 13
interviewWeight: 2
topics: [tailwind css, accessibility, focus, reduced motion]
---

## step focus
title: Seen, named and reachable
kind: code
lang: html
check: script
minutes: 7

### concept
Utilities make it easy to remove things that some people need. The usual finds in a review:

- **`outline-none` with nothing in its place.** The keyboard user can't see where they are. Replace the outline (`focus-visible:outline-2 focus-visible:outline-sky-400`), never only remove it.
- **An icon button without a name.** A screen reader says "button". Give it an `aria-label`, or text with **`sr-only`**, which hides the text from the eye but not from a screen reader. `hidden` hides it from both.
- **Muted text that is too pale.** `text-slate-400` on white looks elegant and has a contrast of about 2.6:1. The limit is 4.5:1.
- **Targets that are too small.** WCAG asks for at least 24 by 24 pixels. About 44 is comfortable for a finger.

A **skip link** uses the pair `sr-only` and `not-sr-only`: it is hidden until it has focus.

```html
<a href="#results" class="sr-only focus:not-sr-only">Skip to the results</a>
```

Here plain `focus:` is right, because the link must appear whenever it has focus.

### interview
Tailwind neither helps nor hurts by itself, but some classes are warning signs: outline-none without a focus-visible style, an icon button with no name, pale grey text. I use focus-visible outlines, sr-only text for names, and not-sr-only on focus for skip links, and I measure the contrast instead of trusting the shade.

### task
Repair this page without changing how it is built:

- the **skip link** (`#skip`) is invisible until it has focus, and then visible;
- the **delete button** (`#delete`) is named "Delete draft" and is at least 2.5rem wide and high. The visible icon stays the only thing one can see;
- the **search field** and the **delete button** show a clear focus indicator (at least 2px) for the keyboard;
- the **hint** (`#hint`) reaches 4.5:1.

### hints
1. The skip link needs two classes from the idea, one of them with a state in front.
2. The button's name can be an attribute or hidden text. Its size is one class.
3. Two elements remove the outline and put nothing in its place.

## step motion
title: Motion that can be switched off
kind: code
lang: html
check: script
minutes: 6

### concept
Some people get dizzy from movement on a screen, and their system says so: `prefers-reduced-motion: reduce`. Tailwind has a variant for each side:

- `motion-reduce:` applies when the person asked for less motion;
- `motion-safe:` applies when they did not.

`motion-safe:animate-bounce` is the safer habit: the movement is opt-in, so nothing has to be undone.

Less motion doesn't mean none. A change of colour or opacity is fine. What should go is what moves, zooms or spins without need. A loading spinner is information, so replace it with something calm instead of removing it.

Also, animate cheap properties: `transition-colors`, `transition-transform` and `transition-opacity` name what changes. `transition-all` animates the layout as well when a size changes.

### interview
I put movement behind motion-safe, so people who asked for reduced motion never get it, and I keep colour and opacity changes. For transitions I name the properties, transform, opacity or colours, instead of transition-all, because animating layout properties is slow.

### task
For people who prefer reduced motion:

- the **New** badge (`#badge`) doesn't bounce;
- the card (`#card`) doesn't move on hover.

For everyone else both stay as they are. For **both groups** the card's border still turns `sky-400` on hover.

### hints
1. You have two choices for each movement: allow it only for one group, or undo it for the other. The first needs fewer classes.
2. A movement on hover has two conditions, so its class gets two prefixes.
