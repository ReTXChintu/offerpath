# CSS interview questions

Short model answers. Say them in your own words. Each one is something you practised in the lessons. The scenario questions (marked "Scenario") are the kind a senior interviewer asks to see how you debug.

### 1. How does the cascade decide which declaration wins?
In this order: origin and importance (`!important` beats normal declarations), then cascade layers, then specificity, then source order. So specificity only matters between declarations of the same importance and layer, and the last rule wins only when everything else is equal.

### 2. How is specificity calculated?
As three numbers compared from left to right: ids, then classes, attributes and pseudo-classes, then elements and pseudo-elements. `#menu a` is 1,0,1 and beats `.nav .link.active` at 0,3,0, because one id outweighs any number of classes. I style with classes and keep specificity low and flat, so later rules can still override earlier ones.

### 3. Scenario: your rule does not apply. How do you find out why?
I open the element in DevTools. The Styles panel lists every matching rule from winner to loser with the losing declarations struck through, so I see which selector wins and why: higher specificity, a later rule, `!important` or an inline style. Then I fix the cause, by lowering the winner or matching its specificity, rather than adding `!important`.

### 4. Why is `!important` a problem, and when is it acceptable?
It moves a declaration into a higher priority group, so it can only be beaten by another `!important`, and the next person has to escalate. It is acceptable in utility classes that must always win, or to override third-party inline styles I do not control. Cascade layers now solve most of those cases without it.

### 5. What do `:is()` and `:where()` do, and how do they differ?
Both match any selector in their list. `:is()` takes the specificity of its most specific argument; `:where()` always has zero specificity. I use `:where()` for resets and default styles, so that any single class can override them.

### 6. What are cascade layers?
`@layer` lets me name groups of styles and fix their order once, for example `reset, base, components, utilities`. A rule in a later layer beats a rule in an earlier layer whatever their specificity. Styles outside any layer beat all layers, and a third-party style sheet can be imported into a low layer so my own styles always win.

### 7. Explain the box model and `box-sizing`.
A box is content, padding, border and margin. With the default `content-box`, `width` is the content only, so padding and border are added to it. With `border-box`, `width` includes padding and border, which makes sizes predictable, so I set it on every element and pseudo-element. Margin is outside the box in both.

### 8. What is margin collapse?
Vertical margins of adjacent blocks combine into the larger one instead of adding up. It also happens between a parent and its first or last child when no padding or border separates them, which makes the child's margin appear outside the parent. It does not happen inside flex or grid containers, or horizontally. `display: flow-root`, padding, or `gap` in a flex or grid layout avoid it.

### 9. `px`, `rem`, `em`, `%`, `vw`: when do you use which?
`rem` for font sizes and spacing, because it follows the user's browser font size. `em` for values that should scale with the element's own text, like a button's padding. `%` for sizes relative to the parent. Viewport units for full-screen sections and, mixed with `rem` inside `clamp()`, for fluid type. `px` for borders and other details that should not scale.

### 10. What is the difference between `display: none`, `visibility: hidden` and `opacity: 0`?
`display: none` removes the box: no space, no interaction, not in the accessibility tree. `visibility: hidden` keeps the space but the element cannot be clicked, focused or read. `opacity: 0` only makes it transparent: it still takes space, receives clicks and focus, and is read by screen readers.

### 11. How do `relative`, `absolute`, `fixed` and `sticky` positioning differ?
`relative` keeps the element in the flow and offsets it from its own place; it is mostly used as the reference for children. `absolute` removes it from the flow and places it against the nearest positioned ancestor. `fixed` places it against the viewport. `sticky` stays in the flow until scrolling reaches its offset, then stays there within its scroll container.

### 12. Scenario: `position: sticky` does not stick. What do you check?
First that it has an offset such as `top: 0`. Then the ancestors: any of them with `overflow: hidden`, `auto` or `scroll` becomes the sticky element's scroll container, which is the usual cause. Finally that its parent is taller than the element, because it cannot leave its parent's box.

### 13. Scenario: a dropdown has `z-index: 9999` and is still behind another element. Why?
`z-index` only orders elements inside the same stacking context. The dropdown's ancestor forms a context (a positioned element with a `z-index`, or `transform`, `opacity` below 1, `filter`), and that whole context sits below the other element's context. I compare the contexts' own `z-index` and raise the ancestor, or remove the context, or render overlays at the end of `body` with a portal.

### 14. When do you use flexbox, and when grid?
Flexbox for one dimension: a bar, a toolbar, the inside of a card, where the content decides the sizes. Grid for two dimensions and for layouts I define first: a page shell, a card gallery, aligned form columns. They combine well: a grid shell with flex rows inside it.

### 15. What do `flex-grow`, `flex-shrink` and `flex-basis` do? What is `flex: 1`?
`flex-basis` is the starting size, `flex-grow` the share of free space an item takes, `flex-shrink` its share of the shortfall. `flex: 1` is `1 1 0`: start from zero and share all the space, so items get equal widths. `flex: none` keeps an item at its own size.

### 16. Scenario: a long title in a flex row pushes the button off the screen, although the title has `text-overflow: ellipsis`. Why?
A flex item cannot shrink below its content's minimum width by default (`min-width: auto`), and for a `nowrap` line that is the whole text. So the item never becomes narrower than the title and the ellipsis never triggers. `min-width: 0` on the flex item that contains the text fixes it, and fixed-size items like avatars get `flex-shrink: 0`.

### 17. How does `repeat(auto-fit, minmax(220px, 1fr))` work?
`minmax(220px, 1fr)` is a column that is at least 220px wide and shares the leftover space; `auto-fit` creates as many of them as fit in the container. The result is a responsive grid with no media queries, driven by the container's width. `auto-fill` differs only when there are few items: it keeps the empty columns, while `auto-fit` collapses them so the items stretch.

### 18. What does mobile first mean, and why do it?
The base styles are for the smallest screen, and `min-width` media queries add layout for wider ones. The base stays simple, the queries only add in one direction so they never overlap or leave gaps, and breakpoints are chosen where the content needs them. It relies on the viewport meta tag.

### 19. Media queries or container queries?
A media query asks about the viewport, a container query about an ancestor I mark with `container-type: inline-size`. I use media queries for the page layout and container queries for reusable components, so the same card can be horizontal in a wide column and stacked in a narrow sidebar on the same screen.

### 20. How do CSS custom properties differ from Sass variables, and how do you build a dark theme with them?
Sass variables are replaced at build time. Custom properties exist in the browser: they inherit, cascade, can change in a media query or on any element, and can be set from JavaScript. For themes I define colour tokens on `:root`, redefine them under `prefers-color-scheme` for the system setting and under an attribute on `html` for the user's own choice, which wins, and set `color-scheme` so native controls match. Components only use `var()`.

### 21. Which properties are cheap to animate, and why?
`transform` and `opacity`, because the browser can animate them on the compositor without redoing layout or paint. Animating `width`, `height`, `top` or `margin` forces a layout on every frame. I also name the properties in a transition instead of `all`, and keep interface motion around 150 milliseconds.

### 22. What is `prefers-reduced-motion`?
A media query that reflects the user's system setting for less motion, which matters for people with vestibular disorders. Inside it I stop decorative loops, remove large movement such as sliding and scaling, and turn off smooth scrolling, while keeping simple fades and essential feedback.

### 23. How do you centre a box horizontally and vertically?
On the parent: `display: grid; place-items: center`, or flex with `justify-content: center` and `align-items: center`. The parent needs a height, such as `min-height: 100vh`. `margin: auto` alone only centres horizontally, and the absolute position plus `translate(-50%, -50%)` method works but takes the element out of the flow.

### 24. Scenario: the page scrolls sideways on a phone. How do you find and fix the cause?
Something is wider than the viewport. I look for it in DevTools, or outline every element to spot the one that sticks out. The usual causes: an image or SVG without `max-width: 100%`, a long unbroken string or code block, a fixed width or `100vw` plus padding, or a flex item that cannot shrink. I fix the element itself; `overflow-x: hidden` on the body only hides the symptom and breaks sticky positioning.

### 25. How do you keep a footer at the bottom of a short page, and cards at equal height with their buttons in a line?
Footer: make the body a flex column (or a grid with rows `auto 1fr auto`) with `min-height: 100vh` and let `main` take the remaining space. Cards: grid and flex items stretch to the tallest by default; inside each card, a flex column with `margin-top: auto` on the button pins it to the bottom.
