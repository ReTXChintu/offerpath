---
id: images
title: Images
order: 3
minutes: 12
interviewWeight: 3
topics: [html, images, alt text, srcset, lazy loading, performance, accessibility]
---

## concept
The preview loads nothing from the network, so an image by address shows its **alt text**. That is what a user sees when an image fails to load, and what a screen reader always says.

## step alt
title: Alt text that does its job
kind: code
lang: html
check: script
minutes: 6

### concept
Every `<img>` needs an `alt` attribute. What goes in it depends on what the image is **for**:

| The image… | `alt` |
|---|---|
| carries information (a photo, a chart) | say what it shows, briefly: `alt="Bar chart: applications doubled in March"` |
| is the only content of a link or button | say where the link goes or what the button does: `alt="Job board home"` |
| is decoration (a divider, a background flourish) | **empty**: `alt=""` so screen readers skip it |

Three common mistakes:

- **No `alt` at all.** A screen reader then reads the file name: "IMG underscore 4032 dot jpeg".
- **`alt="image of…"`** The screen reader already says "image". Start with the content.
- **A description on a decorative image.** "Divider line, image" is noise. Empty alt removes it.

An empty `alt` and a missing `alt` are opposites: the first says "skip me", the second says "I forgot".

### interview
Every image needs an alt attribute. If the image carries information, the alt describes it; if it is the content of a link, the alt says where the link goes; if it is decoration, the alt is empty so screen readers skip it. I never start alt text with "image of", and a missing alt makes the screen reader read the file name.

### task
Fix the four images on this page:

- the logo is the only content of the link to the home page: its alt must say where the link goes (it should contain "home");
- the team photo has no alt: describe it in at least 15 characters, without starting with "image of", "photo of" or "picture of";
- the wavy divider is decoration: screen readers should skip it;
- the chart's alt is "chart.png": say what the chart shows instead (it should mention the applications).

### hints
1. Ask of each image: if it did not load, what text would have to stand in its place? For decoration the answer is nothing.
2. For the logo, think about the link, not the picture. A screen reader says the alt text as the link's name.
3. An image that screen readers should skip still has the alt attribute, with an empty value.

## step responsive
title: The right file for each screen, without layout shift
kind: code
lang: html
check: script
minutes: 6

### concept
One 1600 px wide photo sent to every phone wastes data. `srcset` and `sizes` let the browser choose:

```html
<img
  src="team-800.jpg"
  srcset="team-400.jpg 400w, team-800.jpg 800w, team-1600.jpg 1600w"
  sizes="(max-width: 600px) 100vw, 50vw"
  width="800" height="450"
  alt="…">
```

- **`srcset`** lists the files with their real widths (`400w` means "this file is 400 pixels wide").
- **`sizes`** tells the browser how wide the image will be **displayed**, before any CSS has loaded: full width on small screens, half the viewport otherwise. The browser multiplies by the screen's pixel density and picks a file.
- **`src`** is the fallback.
- **`width` and `height`** give the aspect ratio, so the browser reserves the space before the file arrives. Without them the text jumps when the image loads. That jump is **layout shift** (CLS, a Core Web Vital).

Two more attributes control when it loads:

- **`loading="lazy"`** waits until the image is near the viewport. Use it for images further down the page.
- **Never lazy-load the main image at the top** (often the page's LCP element): it would start loading late. Give it `fetchpriority="high"` instead.

### interview
I give the browser several files with srcset and their widths, and sizes to say how wide the image is displayed, so it downloads the smallest file that looks sharp. I always set width and height so the space is reserved and nothing jumps, which protects CLS. Images below the fold get loading lazy, but never the hero image, because that would delay LCP.

### task
This page has a hero image at the top and two photos further down. Make them efficient:

- the hero gets a `srcset` with at least three files and their widths, plus `sizes`;
- the hero must not be lazy; mark it as high priority;
- every image gets `width` and `height`, so nothing jumps;
- the two office photos, which are further down the page, load lazily.

Keep the alt texts.

### hints
1. In a srcset, each file is followed by a space and its width with the letter w. Files are separated by commas.
2. The sizes attribute says how wide the image is shown. A single value such as the full viewport width is enough here.
3. Lazy loading is for images the visitor has to scroll to. The image at the top should load as early as possible.
