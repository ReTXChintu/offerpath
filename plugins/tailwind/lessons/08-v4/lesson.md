---
id: v4
title: Version 4, and the version 3 project you inherit
order: 8
minutes: 19
interviewWeight: 3
topics: [tailwind css, tailwind v4, migration]
---

## step config
title: The config file nobody reads
kind: predict
minutes: 4
answer: 1

### concept
Version 4 (January 2025) moved the configuration from JavaScript to CSS. Most projects you meet at work began with version 3, so know both:

| | Version 3 | Version 4 |
|---|---|---|
| Entry | `@tailwind base; @tailwind components; @tailwind utilities;` | `@import "tailwindcss";` |
| Theme | `tailwind.config.js` | `@theme { … }` in CSS |
| Files to scan | `content: ['./src/**/*.tsx']`, **required** | found automatically, `@source` for exceptions |
| Dark mode by class | `darkMode: 'class'` | `@custom-variant dark (…)` |
| Own utilities | a JavaScript plugin | `@utility` |
| Build | PostCSS plugin `tailwindcss` | `@tailwindcss/vite`, `@tailwindcss/postcss` or the CLI |
| Engine | JavaScript | a scanner in Rust and Lightning CSS, several times faster |
| Browsers | older ones too | Safari 16.4, Chrome 111, Firefox 128 and newer |

A `tailwind.config.js` is not dead: version 4 still reads one **if the CSS asks for it** with `@config "../tailwind.config.js";`. That is the bridge for a large migration. The official upgrade tool, `npx @tailwindcss/upgrade`, does most of the work.

Version 4 uses cascade layers, `@property` and `color-mix()`. A product that must support older browsers stays on version 3.

### interview
Version 4 is configured in CSS: one import, tokens in @theme, custom variants and utilities as at-rules, and content detection is automatic. In version 3 all of that was tailwind.config.js, and the content list was required. An old config still works in version 4, but only when the CSS loads it with @config. Before I upgrade I check the browser support, because version 4 needs Safari 16.4 or newer.

### prompt
A team upgraded to version 4. The CSS now starts with `@import "tailwindcss";`. Their `tailwind.config.js` still defines the colour `brand`, but `bg-brand` has no effect, and nothing reports an error. Why?

### choices
1. Version 4 needs the colour in every component file
2. Nothing loads the config file: the CSS has no `@config` line and no `@theme` with that colour
3. The colour has to be written in `oklch()` in version 4
4. The `content` list in the config file is missing a path

### why
Version 4 doesn't look for a config file. Without `@config` it is never read, `brand` doesn't exist, and an unknown class is silently skipped. Either load the file as a bridge or move the colour into `@theme`. The `content` list no longer matters, and any CSS colour format works.

## step port
title: Port the config
kind: code
lang: css
check: script
minutes: 8

### concept
The mapping from a version 3 config to version 4 CSS is mechanical:

- `theme.extend.colors.brand` → `--color-brand` in `@theme`;
- `theme.extend.borderRadius.card` → `--radius-card`;
- `theme.extend.screens.tab` → `--breakpoint-tab`;
- `theme.extend.fontFamily.display` → `--font-display`;
- `theme.colors` (**without** `extend`) replaced the default palette → `--color-*: initial` first, then your colours;
- nested colours are joined with a dash: `brand: { 500: … }` → `--color-brand-500`;
- `darkMode` → `@custom-variant dark`;
- `content` → delete it, or `@source` for files that are not found;
- `addUtilities` in a plugin → `@utility`.

### interview
I port a config by its parts: every theme key becomes a variable with the matching prefix in @theme, darkMode becomes a custom variant, a small addUtilities plugin becomes @utility, and the content list goes away. I do it with the upgrade tool first and review the diff, and keep @config as a bridge if there is a big plugin I can't replace yet.

### task
Port `tailwind.config.js` (a tab to read) to `styles.css`. When you are done, nothing should need the config file. The markup stays as it is.

### hints
1. Go through the config from top to bottom. Each part has a counterpart in the list.
2. Dark mode here is the class strategy: something with the class dark, or anything inside it.
3. The plugin's class is used with a breakpoint in front, so a plain CSS class is not enough.

## step renamed
title: Classes that changed their meaning
kind: code
lang: html
check: script
minutes: 7

### concept
Some version 3 class names still exist in version 4 but mean something else. These are the dangerous ones, because nothing breaks loudly:

| Version 3 | The same look in version 4 |
|---|---|
| `shadow-sm` | `shadow-xs` (`shadow` is now called `shadow-sm`; the old name still works) |
| `rounded-sm` | `rounded-xs` (`rounded` is now called `rounded-sm`; the old name still works) |
| `ring` (3px, blue) | `ring-3`, with a colour (`ring` is now 1px in the text's colour) |
| `border` (in `gray-200`) | `border border-gray-200` (the default is now the text's colour) |
| `outline-none` | `outline-hidden` (keeps an outline in high contrast mode) |
| `bg-black bg-opacity-50` | `bg-black/50` (the opacity classes are gone) |
| `!p-4` | `p-4!` (the old form still works) |

The upgrade tool renames them in your files. It can't fix class names that come from a database or are built from strings.

### interview
The risky part of an upgrade is the names that still exist with a new meaning: shadow-sm and rounded-sm are one step larger than before, ring went from three pixels to one, and borders default to the current colour instead of gray-200. The opacity utilities are gone in favour of the slash. I run the upgrade tool and then compare screenshots, because none of this throws an error.

### task
This dialog was written for version 3 and looks wrong in version 4. Give it back its old look with version 4 classes:

- the backdrop (`#backdrop`): black at **50%**;
- the panel (`#panel`): a 1px border in `gray-200`, a radius of 0.25rem, and the smallest shadow, `0 1px 2px` in black at 5%;
- the field (`#email`): on keyboard focus a **3px** ring in `blue-500`. At rest it has none.

### hints
1. Every class you need to change is in the table. Look for the look the task describes, not for the old name.
2. The backdrop is solid black now, because one of its two classes no longer exists. Opacity goes behind a slash.
3. The border and the ring lost their default colours, so each needs a second class.
