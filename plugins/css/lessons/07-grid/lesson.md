---
id: grid
title: Grid
order: 7
minutes: 20
interviewWeight: 3
topics: [css, css grid, layout, responsive design]
---

## concept
Grid lays out in **two dimensions**. You describe the columns and rows on the container, and the children fall into the cells. Flexbox works from the content out ("these items, share the space"); grid works from the layout in ("these tracks, put the items in them"). A page shell, a card gallery and a form with aligned labels are grid jobs.

## step tracks
title: Tracks and the fr unit
kind: code
lang: css
check: script
minutes: 5

### concept
`grid-template-columns` lists the column **tracks**, from left to right:

```css
.layout {
  display: grid;
  grid-template-columns: 240px 1fr;   /* a fixed sidebar, the rest for the content */
  gap: 24px;
}
```

- A length (`240px`, `20rem`) is a fixed track.
- **`fr`** is a share of the space that is **left** after the fixed tracks and the gaps. `1fr 2fr` splits what is left one to two.
- `auto` is as wide as its content needs.
- `repeat(3, 1fr)` is `1fr 1fr 1fr`.
- `minmax(200px, 1fr)` is a track that is at least 200px and at most its share.

The children need no CSS at all: they fill the cells in source order. And by default every item **stretches** to fill its cell, so two columns are automatically the same height.

### interview
Grid is two-dimensional: I define tracks on the container with grid-template-columns and rows, and items are placed into the cells. The fr unit shares the space left after fixed tracks and gaps. Items stretch to their cell by default, which gives equal-height columns for free.

### task
The filters and the results are stacked. Put them side by side with grid:

- the filters column is exactly 240px wide;
- the results take all the remaining width;
- there are 24px between the two.

### hints
1. Everything goes on the container: its display, a list of two column sizes, and the space between them.
2. The second column's size is not a length. It is one share of what is left.

## step fr
title: Predict the tracks
kind: predict
answer: 1
minutes: 3

### concept
To compute `fr` tracks, the browser first takes away everything that is fixed: the fixed tracks **and the gaps**. What remains is divided by the total number of `fr`.

### task
```css
.grid {
  display: grid;
  width: 860px;
  gap: 30px;
  grid-template-columns: 200px 1fr 2fr;
}
```

How wide are the second and the third column?

### choices
1. 220px and 440px
2. 200px and 400px
3. 330px and 330px
4. 286px and 573px

### why
There are three columns, so two gaps: 60px. Fixed: 200px + 60px = 260px. Left over: 860 − 260 = 600px, shared as 1 + 2 = 3 parts of 200px. So the tracks are 200px and 400px. The first answer forgets the gaps. This is also why `fr` is safer than percentages: `50% 50%` plus a gap overflows, `1fr 1fr` plus a gap never does.

## step auto-fit
title: Responsive cards without media queries
kind: code
lang: css
check: script
minutes: 6

### concept
One line gives you a card grid that adapts to any width:

```css
grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
```

Read it from the inside:

- `minmax(220px, 1fr)`: each column is at least 220px wide, and shares the leftover space;
- `repeat(auto-fit, …)`: make **as many** such columns as fit.

So a phone gets one column, a tablet three, a laptop five, and nobody wrote a breakpoint. The layout responds to the **container's** width, not the viewport's, which makes the component reusable in a sidebar or a modal.

`auto-fit` and `auto-fill` differ only when there are fewer items than columns:

- **`auto-fit`** collapses the empty columns, so the items stretch across the full width;
- **`auto-fill`** keeps the empty columns, so the items stay at their minimum-ish size.

One trap: on a screen narrower than the minimum (a 200px wide container with a 220px minimum), the column overflows. `minmax(min(220px, 100%), 1fr)` prevents that.

### interview
Repeat auto-fit with minmax makes as many columns as fit, each at least the minimum and sharing the rest, so a card grid is responsive without media queries and reacts to its container. Auto-fit collapses empty tracks so items stretch; auto-fill keeps them.

### task
This card grid switches between one, two and three columns with media queries. Replace them:

- as many columns as fit, each at least 220px wide, sharing the leftover width;
- when there are only two cards, they share the whole width;
- no media queries.

The checks count the columns at 375, 768 and 1280 px, then hide four of the six cards.

### hints
1. One declaration for the columns replaces all three. It repeats a track definition a number of times that the browser chooses.
2. The track is a range: a smallest size in pixels and a largest size that is a share of the space.
3. Two keywords can stand for "as many as fit". They differ in what happens to columns that stay empty.

## step areas
title: A page shell with named areas
kind: code
lang: css
check: script
minutes: 6

### concept
For a whole page, naming the cells reads better than counting lines:

```css
.app {
  display: grid;
  grid-template-columns: 220px 1fr;
  grid-template-rows: auto 1fr auto;
  grid-template-areas:
    "head head"
    "side main"
    "foot foot";
}
.head { grid-area: head; }
.side { grid-area: side; }
```

Each string is a row, each word a cell. A name repeated across cells makes that area span them. The children are placed by name, so their order in the HTML no longer matters for the layout (keep it logical anyway: screen readers and the Tab key follow the HTML).

Changing the layout at a breakpoint is then one property: redraw the map.

```css
@media (min-width: 768px) {
  .app { grid-template-areas: "head head" "side main" "foot foot"; }
}
```

The `1fr` row makes the middle take all the height that is left, which keeps the footer at the bottom of a `min-height: 100vh` shell.

### interview
With grid-template-areas I draw the layout as rows of named cells and assign children with grid-area. A responsive change is just a new map inside a media query. Combined with rows of auto, one fr, auto, the middle row takes the remaining height.

### task
The four parts of this app already have their `grid-area` names (`head`, `side`, `main`, `foot`). On a phone they are stacked in one column, which is right.

From **768px** up, arrange them with named areas:

- two columns: 220px for the sidebar, the rest for the main area;
- the header spans both columns at the top, the footer both at the bottom;
- the sidebar and the main area sit side by side between them, and that row takes the leftover height.

Write it mobile first: add a `min-width` media query, and leave the phone layout as it is.

### hints
1. Inside the media query, three properties on the container describe the shell: its columns, its rows and the map of areas.
2. The map has three rows. In the first and the last, the same name is written twice.
3. The middle row should take the height that is left: its size is one share, the other two are as tall as their content.
