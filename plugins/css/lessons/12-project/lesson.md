---
id: project
title: Project: a responsive dashboard shell
order: 12
minutes: 30
interviewWeight: 3
project: true
topics: [css, layout, css grid, flexbox, responsive design, theming]
---

## concept
"Build the shell of a dashboard" is a common live-coding and take-home task: a top bar, a menu, a main area with cards. It uses most of what you practised: grid areas, sticky positioning, flexbox, auto-fit, tokens and themes, and motion that respects the user.

You build it in three steps. Each step starts from the result of the one before. The page's colours are tokens from the start, and the HTML is in the `index.html` tab.

## step shell
title: The shell: grid areas and a sticky top bar
kind: code
lang: css
check: script
minutes: 10

### concept
Start with the big boxes and ignore what is inside them. Phones first: one column, in reading order. Then a breakpoint where the menu has room to stand beside the content.

### interview
I build a layout from the outside in: the page shell with grid areas first, mobile first, then one media query that redraws the areas for wide screens. A sticky top bar stays in the flow, so the content does not hide under it.

### task
The three parts of the app (`.topbar`, `.sidebar`, `.main`) are plain blocks. Make `.app` a grid with named areas `top`, `side` and `main`:

- **Phones** (the base): one column, in the order top bar, menu, main. The main row takes the leftover height.
- **From 900px**: the menu is a 220px column on the left, **as tall as the whole app**; the top bar and the main area are to its right, one above the other.
- The top bar **stays at the top of the viewport** when the page scrolls, at every width.

### hints
1. This is the grid lesson's last step, and the sticky step of the positioning lesson.
2. In the wide layout the word side appears in both rows of the map, in the first column. That makes the menu span the full height.
3. A sticky element needs an offset, and it should paint above the content that scrolls under it.

## step parts
title: Inside the shell: flex rows and an auto-fit grid
kind: code
lang: css
check: script
minutes: 10

### concept
Now the insides. Each part is a small one-dimensional layout (flexbox), except the stat cards, which are a grid that decides its own number of columns.

### interview
Inside a grid shell I use flexbox for the one-dimensional parts, such as a bar with items at both ends or a list of links, and an auto-fit grid for cards so their number of columns follows the space they have.

### task
- **Top bar**: the brand at the left edge, the button at the right edge, centred on each other vertically.
- **Menu**: on phones the four links sit in a row with 4px between them (they may wrap). From 900px they are stacked, one per row, each as wide as the menu.
- **Stat cards**: as many columns as fit, each at least 140px wide, sharing the leftover width, with a 16px gap and no media query. On a phone that makes two columns, on a laptop four.

### hints
1. The top bar is the flexbox lesson's first step.
2. The menu is a flex container whose direction changes at 900px. In a column, flex items stretch across by default.
3. The stat cards are the grid lesson's auto-fit step, with a smaller minimum.

## step polish
title: Themes, focus and calm motion
kind: code
lang: css
check: script
minutes: 10

### concept
The last pass is what reviewers look for after the layout works: a light theme from the same tokens, a visible focus style, and motion that is short, cheap and optional.

### interview
After the layout works I check three things: the theme tokens in both schemes with their contrast, a visible focus-visible style on every control, and transitions limited to transform and opacity-like properties, with movement removed under prefers-reduced-motion.

### task
- **Light theme**: when `<html>` has `data-theme="light"`, use these tokens and `color-scheme: light`: `--bg: #f4f6fa`, `--surface: #ffffff`, `--border: #c9d1de`, `--text: #0f1626`, `--muted: #465166`, `--accent: #1f4fd8`, `--on-accent: #ffffff`.
- **Focus**: links and buttons show a 2px solid outline when focused with the keyboard.
- **Motion**: the button transitions `all` over a second. Animate only `transform` and `filter`, in 150ms.
- **Reduced motion**: with `prefers-reduced-motion: reduce`, the button has no transition and does not move on hover.

### hints
1. The light theme is the theming lesson: one rule with an attribute selector that redefines the tokens.
2. Focus and the transition are the motion lesson's first step. One rule can cover links and buttons.
3. Reduced motion is the motion lesson's last step: a media query that switches the movement off.
