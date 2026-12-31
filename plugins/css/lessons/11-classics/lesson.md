---
id: classics
title: The classic layout tasks
order: 11
minutes: 16
interviewWeight: 3
topics: [css, layout, centering, flexbox, css grid, interview tasks]
---

## concept
Three tasks come up in interviews again and again, because each one used to be hard and now takes a few lines, if you know why they work: centring a box, keeping a footer at the bottom, and cards of equal height with their buttons in a line.

## step center
title: Centre a box, both ways
kind: code
lang: css
check: script
minutes: 4

### concept
"How do you centre a div?" has a short answer today. The **parent** does it:

```css
.stage { display: grid; place-items: center; }                             /* grid: two lines */
.stage { display: flex; justify-content: center; align-items: center; }   /* flex: three */
```

`place-items` is the shorthand for `align-items` and `justify-items`. Both ways need the parent to have a **height** to centre in: `min-height: 100vh` for a full screen (or `100dvh`, which follows a phone's address bar as it shows and hides).

The older answers, which still appear in code you will maintain:

- `margin: 0 auto` centres a block **horizontally** only, and only if it has a width.
- `position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%)` centres the child from its own side. It takes the child out of the flow, so the parent no longer grows with it.
- `text-align: center` centres inline content, not boxes.

### interview
I centre with the parent: display grid and place-items center, or flex with justify-content and align-items center, and the parent needs a height such as min-height 100 viewport height. Margin auto only centres horizontally, and the absolute position with translate trick works but takes the element out of the flow.

### task
The box sits in the top left corner of the stage. Centre it **horizontally and vertically** in the stage, which should be as tall as the viewport, whatever the viewport's size.

### hints
1. The stage needs a height before anything can be centred vertically in it. Which unit is the viewport's height?
2. Then make the stage a grid or a flex container and centre its item on both axes.

## step sticky-footer
title: A footer that stays at the bottom
kind: code
lang: css
check: script
minutes: 6

### concept
On a page with little content, the footer follows the content and floats in the middle of the screen. The wish has two halves:

- short page: the footer sits at the **bottom of the viewport**;
- long page: the footer comes **after the content**, as usual. So `position: fixed` is the wrong answer: it would cover the content.

The solution is to make the page a column that is at least as tall as the viewport, and let the main part take the spare height:

```css
body { min-height: 100vh; display: flex; flex-direction: column; }
main { flex: 1; }
```

or with grid, which reads like a description of the page:

```css
body { min-height: 100vh; display: grid; grid-template-rows: auto 1fr auto; }
```

`min-height`, not `height`: with `height: 100vh` the body could not grow with long content, and the footer would be drawn over it.

### interview
For a sticky footer I make the body a flex column, or a grid with rows auto, one fr, auto, with min-height of the viewport, and let main take the remaining space. With short content the footer is pushed to the bottom; with long content the page just grows. I use min-height rather than height, and never position fixed.

### task
This page has a header, a short main part and a footer. The footer floats right under the text.

- When the content is short, the footer must sit at the bottom of the viewport.
- When the content is long, the footer must come after it, as on any page. The checks make the content 2000px tall to try.
- Don't use `position`.

### hints
1. The body should be at least as tall as the viewport, and lay its three children out in a column.
2. One of the three children should take all the height that is left over. Which one, and which flex or grid value says "the rest"?

## step equal-cards
title: Equal cards with the button at the bottom
kind: code
lang: css
check: script
minutes: 6

### concept
A row of cards with different amounts of text has two problems: ragged bottoms, and buttons at different heights.

**Equal height** comes free from grid and flexbox: items **stretch** to the height of the tallest one in their row (`align-items: stretch` is the default). If your cards are ragged, something turned that off, often `align-items: start`.

**The button at the bottom** needs the card itself to be a flex column. Then one of these pushes the last item down:

```css
.card      { display: flex; flex-direction: column; }
.card .btn { margin-top: auto; }     /* an auto margin takes all the free space */
```

`margin-top: auto` on a flex item absorbs the spare space above it. The alternative is `flex: 1` on the text block before the button.

In a column, flex items also stretch **sideways**, so the button would become as wide as the card. `align-self: flex-start` keeps it at its natural width.

### interview
Cards in a grid or flex row are equal height by default because items stretch. To pin a button to the bottom I make each card a flex column and give the button margin-top auto, which absorbs the free space, and align-self flex-start so it keeps its natural width.

### task
The three job cards have different heights, and their "View job" buttons are at three different levels.

- All three cards are as tall as the tallest one.
- Each button sits at the bottom of its card, so the three buttons form a line.
- The buttons keep their natural width.

### hints
1. The grid already stretches its items by default. One declaration in the starter switches that off.
2. For the button, the card has to become a column of flex items. Then an automatic margin above the button takes all the free space.
3. In a flex column, items stretch across. One property on the button itself keeps it at the start of the cross axis.
