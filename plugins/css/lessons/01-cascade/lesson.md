---
id: cascade
title: The cascade, specificity and layers
order: 1
minutes: 20
interviewWeight: 3
topics: [css, specificity, cascade, cascade layers, selectors]
---

## concept
In these lessons you edit `styles.css`. The page it styles is in the `index.html` tab, to read. The **preview** shows the real page, and the checks measure it: computed colours, the real positions and sizes of boxes at a phone's, a tablet's and a laptop's width. Text matching would accept CSS that does nothing; here only the result counts.

## step specificity
title: Why your rule loses
kind: code
lang: css
check: script
minutes: 6

### concept
When two rules set the same property on the same element, the browser picks one. For normal author styles the order of the tests is:

1. **Specificity** of the selector. The more specific rule wins.
2. **Source order.** With equal specificity, the later rule wins.

Specificity is three numbers, compared from left to right:

| | counts | example |
|---|---|---|
| A | ids | `#menu` |
| B | classes, attributes, pseudo-classes | `.active`, `[type="text"]`, `:hover` |
| C | elements and pseudo-elements | `a`, `::before` |

```css
#menu a   { color: grey; }   /* 1,0,1 */
.active   { color: blue; }   /* 0,1,0 */
```

`1,0,1` beats `0,1,0`, because the first number is compared first. **One id outweighs any number of classes.** That is why ids make poor styling hooks: everything that follows must use an id too, or `!important`.

`!important` is not a fix. It moves the declaration into a higher priority group, and the next person can only beat it with another `!important`. The fix is to make the two selectors comparable: raise yours a little, or lower the other.

Open DevTools on any element and look at the Styles panel: rules are listed from winner to loser, and the losers' declarations are struck through.

### interview
The cascade first compares origin and importance, then specificity, then source order. Specificity counts ids, then classes, attributes and pseudo-classes, then elements. An id beats any number of classes, so I style with classes and keep specificity low and flat. I avoid important, because it can only be overridden by more important.

### task
The link to the current page has the class `active`. It should be blue and underlined, and it is neither: `#menu a` wins.

Make the active link blue (`#7896f8`) and underlined. The other two links stay grey without an underline. Don't use `!important`, and you cannot change the HTML.

### hints
1. Count the three numbers for both selectors. Which one has an id?
2. You can win in two ways: add what the stronger selector has to yours, or rewrite the stronger selector so that it no longer needs the id.

## step which-wins
title: Predict the colour
kind: predict
answer: 2
minutes: 3

### concept
Above specificity sits **importance**. A declaration with `!important` beats every normal declaration, whatever the selectors are. Among several `!important` declarations, specificity decides again.

Inline styles (`style="…"`) beat every selector, but lose to `!important` in a style sheet.

### task
```html
<p id="note" class="text muted">Hello</p>
```

```css
p.text.muted { color: green; }
#note        { color: blue; }
.muted       { color: red !important; }
p            { color: black; }
```

Which colour is the text?

### choices
1. Green: it has the most parts in its selector.
2. Blue: an id beats classes.
3. Red: `!important` beats every normal declaration.
4. Black: the last rule wins.

### why
Without `!important` the answer would be blue: `#note` is `1,0,0`, which beats `0,2,1`. But importance is compared before specificity, and only the red declaration is important. Source order is the last tie-breaker and only matters between rules of equal specificity, so the final `p` rule never had a chance.

## step where
title: Defaults that are easy to override: :where()
kind: code
lang: css
check: script
minutes: 5

### concept
Two pseudo-classes take a list of selectors and differ only in specificity:

- **`:is(a, b)`** matches any of them and has the specificity of its **most specific** argument.
- **`:where(a, b)`** matches the same elements and always has **zero** specificity.

That makes `:where()` the tool for defaults. Styles that say "links in articles look like this, unless something more specific says otherwise" should lose to any class:

```css
:where(article a) { color: lightblue; }   /* 0,0,0 */
.btn              { color: black; }       /* 0,1,0: wins */
```

Without `:where()`, `article a` is `0,0,2` and `article.post a` is `0,1,2`, which beats a single class. Then every component has to fight the defaults.

CSS resets and design systems use `:where()` for exactly this reason: their base styles never win a specificity fight.

### interview
Is and where both match a list of selectors. Is takes the specificity of its most specific argument, where always has zero specificity. I use where for resets and default styles, so that any single class can override them without a specificity battle.

### task
The "Apply now" button is a link with the class `btn`. Its text should be dark and not underlined, but the article's default link styles win, because `article.post a` is more specific than `.btn`.

Lower the specificity of the default link rule to zero. Keep `.btn` as it is. The ordinary link in the paragraph must stay light blue and underlined. No `!important`.

### hints
1. You don't have to make the button's selector stronger. Which of the two pseudo-classes from the lesson removes a selector's weight?
2. Wrap the whole selector of the default rule in it. The rule matches the same elements as before and now loses to any class.

## step layers
title: Cascade layers: order beats specificity
kind: code
lang: css
check: script
minutes: 6

### concept
`@layer` adds a new test to the cascade, **before specificity**. You name your layers once, in order:

```css
@layer reset, base, components, utilities;

@layer components {
  .card.is-open .panel { display: block; }   /* 0,3,0 */
}
@layer utilities {
  .hidden { display: none; }                 /* 0,1,0, and it wins */
}
```

A rule in a **later layer beats a rule in an earlier layer, whatever their specificity**. Specificity and source order only decide between rules of the same layer.

Three facts to know:

- The **first** `@layer` statement fixes the order. Later blocks can add rules to a layer in any place in the file.
- Styles **outside any layer beat all layered styles**. So when you adopt layers, put everything in one.
- A third-party style sheet can be loaded into a low layer (`@import url(lib.css) layer(vendor);`), and then your own styles always win.

This replaces the old fights: no `!important` on utilities, no doubled class names to raise specificity.

### interview
Cascade layers let me decide which group of styles wins before specificity is compared: a later layer beats an earlier one. I declare the order once, for example reset, base, components, utilities, so a simple utility class beats a more specific component selector. Unlayered styles beat all layers, and third-party CSS can go into a low layer.

### task
The filter panel has the utility class `hidden`, but it is still visible: `.card.is-open .panel` is more specific than `.hidden`.

Sort the styles into layers so that utilities always win:

- declare the layer order first: `base`, `components`, `utilities`;
- put the `body` rule in `base`, the three `.card` rules in `components` and `.hidden` in `utilities`;
- leave no rule outside a layer, and don't change any selector.

### hints
1. The order comes from one statement at the top that only lists the layer names.
2. Each group of rules is wrapped in a block that names its layer. The rules inside stay exactly as they are.
3. If the panel is still visible, look for a rule you left outside the blocks: unlayered rules beat every layer.
