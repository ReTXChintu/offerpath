---
id: motion
title: Transitions, animations and reduced motion
order: 10
minutes: 15
interviewWeight: 2
topics: [css, transitions, animations, keyframes, performance, accessibility]
---

## step transition
title: A transition that is cheap and reaches the keyboard
kind: code
lang: css
check: script
minutes: 5

### concept
A **transition** animates a property from its old value to its new one whenever it changes: on `:hover`, on `:focus-visible`, when a class is added.

```css
.btn {
  transition: background-color 150ms ease-out, transform 150ms ease-out;
}
.btn:hover { background-color: #a3b8fa; transform: translateY(-2px); }
```

The shorthand is `property duration timing-function delay`. Three habits separate good answers from average ones:

- **Name the properties.** `transition: all` animates everything that ever changes, including things you did not plan (a layout change, a theme switch), and makes the browser watch every property.
- **Prefer `transform` and `opacity`.** The browser can animate these on the compositor, without redoing layout or paint. Animating `width`, `height`, `top` or `margin` forces a layout on every frame and stutters.
- **Keep interface motion short**: 100 to 200ms for hover and press feedback. Two seconds feels broken.

And motion must not be the only feedback. A hover effect means nothing to a keyboard user: give the same element a visible **`:focus-visible`** style. Never write `outline: none` without putting something in its place.

### interview
A transition animates a property change over a duration. I list the exact properties instead of all, keep interface transitions around 150 milliseconds, and animate transform and opacity because they run on the compositor without layout. Any hover feedback gets a matching focus-visible style, and I never remove the focus outline without a replacement.

### task
This button's hover effect is slow, wasteful and invisible to keyboard users:

- it transitions `all` properties over 2 seconds: animate only `background-color` and `transform`, in 150ms;
- the rule that removes the focus outline has to go;
- when the button is focused with the keyboard, it shows a 2px solid outline (use `:focus-visible`).

Keep the hover rule as it is. Hover over the button in the preview, and press Tab to focus it.

### hints
1. The transition names what to animate. List the two properties, each with its duration, separated by a comma.
2. Delete the rule that sets the outline to none, then add one for the pseudo-class that matches keyboard focus only.

## step keyframes
title: A spinner with keyframes
kind: code
lang: css
check: script
minutes: 5

### concept
A transition needs a change to start it and has two states. An **animation** runs by itself and can have any number of steps, defined in `@keyframes`:

```css
@keyframes spin {
  to { transform: rotate(360deg); }      /* `from` is the element's own style */
}

.spinner {
  animation: spin 0.8s linear infinite;  /* name duration timing-function iteration-count */
}
```

Other parts of the shorthand: `animation-delay`, `animation-direction: alternate` (back and forth), `animation-fill-mode: forwards` (keep the last frame), `animation-play-state: paused`.

Timing functions: `linear` for continuous rotation (anything else makes a spinner stutter at each turn), `ease-out` for things entering, `ease-in` for things leaving.

A loading indicator also needs to exist for people who cannot see it: `role="status"` with a text alternative, as in this page's HTML.

### interview
Keyframes define the steps of an animation, and the animation shorthand applies them with a duration, a timing function and an iteration count. Unlike a transition, an animation starts by itself and can loop. For a spinner I rotate with transform, linear timing and infinite iterations.

### task
The spinner is a ring that does not move. Make it spin:

- define `@keyframes` that rotate the element one full turn (360 degrees) with `transform`;
- run that animation on `.spinner`: one turn takes 0.8 seconds, at constant speed, forever.

### hints
1. The keyframes need only the end state: a full rotation. The start is the element as it is.
2. On the spinner, one shorthand names the keyframes and gives the duration, the timing function for constant speed and the iteration count for "forever".

## step reduced-motion
title: Respect prefers-reduced-motion
kind: code
lang: css
check: script
minutes: 5

### concept
For some people, movement on screen causes dizziness, nausea or migraines (vestibular disorders). Operating systems have a "reduce motion" setting, and CSS can read it:

```css
@media (prefers-reduced-motion: reduce) {
  .pulse           { animation: none; }
  .card            { transition: none; }
  .card:hover      { transform: none; }
  html             { scroll-behavior: auto; }
}
```

What to reduce:

- **Decorative loops** (a pulsing dot, a floating illustration): stop them.
- **Large movement** (sliding panels, parallax, a card that lifts): remove the movement. A quick fade is usually fine.
- **Smooth scrolling**: back to instant.
- **Essential feedback** (a progress indicator) can stay, calmer.

"Reduce" does not mean "remove every animation": a colour fade is not the problem. The setting is about motion across the screen.

Some teams write it the other way around, with all motion inside `@media (prefers-reduced-motion: no-preference)`. Then a forgotten animation is off by default for those users.

A check cannot change your system's setting, so this step reads the rules from your style sheet.

### interview
Prefers-reduced-motion is a media query that reflects the user's system setting. Inside it I stop decorative loops, remove large movement such as sliding and scaling, and turn off smooth scrolling, while keeping simple fades and essential feedback. It is an accessibility requirement for people with vestibular disorders, not a nice-to-have.

### task
This page moves in three ways: a dot that pulses forever, a card that lifts on hover, and smooth scrolling. Add a block for people who asked for reduced motion:

- the `.pulse` dot stops animating;
- the `.card` has no transition, and does not move on hover;
- scrolling is instant again (`scroll-behavior: auto` on `html`).

Leave the existing rules as they are: with no preference, everything still moves.

### hints
1. All four rules go inside one media query. Its feature is prefers-reduced-motion and its value is reduce.
2. Inside it, repeat the selectors that cause movement and set each moving property to its "off" value: none for the animation, the transition and the transform, auto for the scrolling.
