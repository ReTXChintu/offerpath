---
id: layouts
title: Layouts interviewers ask for
order: 12
minutes: 24
interviewWeight: 3
topics: [tailwind css, layout, sticky, modal, forms]
---

## step header
title: A sticky header
kind: code
lang: html
check: script
minutes: 7

### concept
| Class | CSS |
|---|---|
| `sticky top-0` | `position: sticky; top: 0` |
| `z-10` | `z-index: 10` |
| `bg-slate-950/90` | a colour at 90% |
| `backdrop-blur-sm` | blurs what is behind |
| `scroll-mt-20` | `scroll-margin-top: 5rem` |

Three details separate a good answer from a quick one:

- The header needs a **background**, or the text scrolls visibly through it.
- It needs a **`z-index`**. A positioned element later in the page paints over it otherwise.
- **Links to a section** (`#pricing`) scroll its heading to the very top, under the header. `scroll-mt-*` on the sections leaves room.

### interview
A sticky header is sticky with top zero, a background and a z-index. Two things are easily forgotten: positioned content paints over it without the z-index, and anchor links hide the heading under it, so I give the sections a scroll margin of at least the header's height. If it doesn't stick, I look for an ancestor with overflow.

### task
Finish the page:

- the header (`#top`) stays at the top while the page scrolls;
- nothing paints over it, also not the **New** label, and nothing shines through more than faintly (at least 80% opaque);
- a link to `#pricing` or `#faq` leaves the section's heading visible below the header.

### hints
1. The header needs a position, an offset, a layer and a background.
2. The header is 4rem high. A section that is scrolled to has to stop at least that far from the top.

## step modal
title: A modal that survives a small screen
kind: code
lang: html
check: script
minutes: 9

### concept
The overlay is `fixed inset-0`: fixed to the window, with `top`, `right`, `bottom` and `left` at 0. As a grid with `place-items-center` it centres the panel. Padding on the overlay keeps the panel away from the window's edges.

The part people miss is a **long text on a low screen**: the panel grows past the window, and the buttons can't be reached. The answer is a panel with a maximum height, in which only the middle part scrolls:

- the panel: `flex flex-col` with a `max-h-*`;
- the middle: `overflow-y-auto`, and in a flex column it also needs `min-h-0` when it isn't a scroll container itself;
- header and footer keep their size.

`max-h-full` in the padded overlay means "as high as there is room". Heights in `dvh` follow a phone's address bar, `vh` doesn't.

In real code start from `<dialog>` and `showModal()`: it brings the top layer, the Escape key, focus handling, and a backdrop you style with `backdrop:bg-black/60`. This step is about the layout, which is the same for both.

### interview
The overlay is fixed with inset zero and centres the panel with grid. The panel has a max width and a max height, and only its body scrolls, so the title and the buttons stay reachable on a small screen. In real code I use the native dialog element with showModal, because it gives me the top layer, focus handling and Escape, and I only style it.

### task
Lay out the modal:

- the overlay (`#overlay`) covers the **window**, also when the page is scrolled, above everything else, in black at **60%**;
- the panel (`#panel`) is centred, at most 28rem wide, and at least 1rem away from every edge of the window;
- when the window is low, only `#body` scrolls. The title and the buttons stay in view.

### hints
1. The overlay does three jobs: position, layer and centring. The distance to the edges is its padding.
2. The panel needs a limit for its height, relative to the overlay. Then it must be a column whose middle part gives way.
3. When the panel ignores its maximum, look at the grid row: a percentage needs a parent with a definite height, and a flex container that stretches or a value in viewport units helps.

## step form
title: A form in two columns
kind: code
lang: html
check: script
minutes: 8

### concept
A form is a grid: one column on a phone, two from `sm:`. Each cell holds a label above its field. Fields that need the width span both columns.

- `w-full` on inputs. Without it an input has its own width of about 20 characters.
- `min-w-0` on cells when something in them is wide.
- **Font size 1rem** on phones: Safari on iOS zooms the page into any field with smaller text. That is why you see `text-base sm:text-sm`.
- The **error state** comes from the attribute that screen readers use: `aria-invalid:border-red-700`. The variant is for `aria-invalid="true"`.

### interview
I build a form as a grid, one column on phones and two from the small breakpoint, with the label above each field and full-width inputs. The error style hangs on aria-invalid, so the look and what a screen reader announces are the same state. On phones the inputs have 16 pixel text, or iOS zooms in on focus.

### task
Lay out the form:

- one column on phones, **two from 40rem** (640px), with a 1rem gap in both directions;
- the email field and the row with the button take the full width of the form;
- every label sits above its field, and every field fills its cell;
- a field with `aria-invalid="true"` has a `red-700` border, the others `slate-300`. Give all three fields the same classes;
- the button fills the row on phones. From 40rem it is only as wide as its text, at the right.

### hints
1. The form is the grid. The cells already exist as div elements.
2. An input is an inline element with its own width. One class makes it fill the cell and puts it on its own line.
3. For the button, combine a width that ends at a breakpoint with something that pushes it to the right from there on.
