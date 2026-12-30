# HTML interview questions

Short model answers. Say them in your own words. Each one is something you practised in the lessons. The scenario questions (marked "Scenario") are the kind a senior interviewer asks to see how you reason.

### 1. What does the doctype do, and what happens without it?
`<!doctype html>` puts the browser in standards mode. Without it the browser falls back to quirks mode, where the box model and some layout rules behave as in very old browsers, so the same CSS gives different results. It is one line and it always comes first.

### 2. What is semantic HTML, and why does it matter?
Using the element that says what the content **is**: `nav`, `main`, `button`, `h2`, `table`, instead of a `div` with a class. It matters for three audiences: assistive technology gets roles and landmarks to navigate by, search engines understand the structure, and the browser gives you behaviour for free, such as focus and keyboard support on a button.

### 3. Which landmark elements do you know, and how many `main` elements can a page have?
`header` (banner), `nav` (navigation), `main`, `aside` (complementary), `footer` (contentinfo), and a `section` or `form` that has an accessible name. A page has one visible `main`. A `header` or `footer` inside an `article` or `section` is not a landmark, only the header of that part.

### 4. How do you choose heading levels?
By structure, never by size. One `h1` names the page; `h2` to `h6` nest under it without skipping a level on the way down, because screen reader users list the headings and jump by level. If a level looks wrong, I change the CSS.

### 5. `section`, `article` or `div`?
`article` is for content that stands on its own and could be reused elsewhere: a post, a comment, a job card. `section` is a thematic part of a page, usually with its own heading. `div` has no meaning: I use it when I only need a hook for styling or layout.

### 6. What makes a good link, and what is `rel="noopener"` for?
A link has an `href` and text that makes sense out of context, because screen reader users browse a list of links: "2026 salary guide", not "click here". With `target="_blank"`, `noopener` stops the new page from reaching mine through `window.opener`. Modern browsers add it by default, but I know why it exists, and I tell the user the link opens a new tab.

### 7. When is `alt` empty, and when is it missing?
Every `img` has an `alt` attribute. It describes the image when the image carries information, says where the link goes when the image is a link's only content, and is **empty** for decoration, so screen readers skip it. A missing `alt` is a bug: the screen reader reads the file name.

### 8. How do `srcset` and `sizes` work?
`srcset` lists files with their real widths (`800w`). `sizes` tells the browser how wide the image will be displayed, before the CSS has loaded. From that and the screen's pixel density the browser picks the smallest file that still looks sharp. `src` stays as the fallback.

### 9. How do images cause layout shift, and how do you prevent it?
Without known dimensions the browser gives the image no space until the file arrives, then pushes the content down. Setting `width` and `height` (or `aspect-ratio` in CSS) lets it reserve the space. I lazy-load images below the fold with `loading="lazy"`, but never the main image at the top, because that would delay the largest contentful paint.

### 10. How do you make a data table accessible?
Header cells are `th`, with `scope="col"` or `scope="row"`, so each data cell is announced with its headers. A `caption` names the table, and `thead` and `tbody` group the rows. I use tables only for data with rows and columns, never for layout.

### 11. How do you label a form control? Why is a placeholder not enough?
With a `label`, linked by `for` and `id` or wrapped around the control. That gives the control its accessible name and makes the label clickable. A placeholder disappears when the user types, often fails contrast, and is not announced reliably, so it can only show an example. `aria-label` is for controls with no visible text.

### 12. Why do input types and `autocomplete` matter?
The type changes the phone keyboard and adds free validation: `email`, `tel`, `url`, `number`, `date`. `autocomplete` tokens such as `name`, `email` and `new-password` let browsers and password managers fill the form, which WCAG requires for fields about the user.

### 13. What does native form validation give you, and what are its limits?
`required`, `type`, `minlength`, `min`, `max` and `pattern` make the browser block submission, focus the first invalid field and show a message, with `:invalid` and `:user-invalid` for styling. The limits: the messages are hard to style and word, and it is a convenience for the user, not security. The server validates again. Libraries usually set `novalidate` and build on the same constraint API.

### 14. Scenario: a user says "the page reloads when I click Show password". What happened?
The button is inside a `form` and has no `type`, so it is a submit button by default. The fix is `type="button"`. I keep one submit button per form and give every other button an explicit type.

### 15. `button` or `a`? And why not a `div` with a click handler?
A link goes somewhere, a button does something. Both are focusable, keyboard operable and announced with their role for free. A clickable `div` has none of that: to repair it I would need a role, a tabindex, key handlers for Enter and Space and a disabled state. Using the native element is less code and fewer bugs.

### 16. When do you use ARIA, and when is it wrong?
ARIA only changes what assistive technology is told; it adds no behaviour. So the first rule is to use a native element when one exists. I use ARIA for what HTML cannot say: `aria-current`, `aria-expanded`, `aria-describedby`, live regions, and `aria-label` for controls without visible text. It is wrong when it repeats the element's own role, contradicts the visible text, or hides something focusable with `aria-hidden`.

### 17. Scenario: you are asked to review a page for keyboard accessibility. What do you check?
I put the mouse away and press Tab. Every control must be reachable, in reading order, with a visible focus indicator; nothing may trap the focus except an open modal; a skip link should come first. Then I check that Enter and Space work on custom controls, that Escape closes overlays and returns the focus, and that no element uses a positive `tabindex`.

### 18. What are the contrast requirements?
WCAG AA asks for a ratio of at least 4.5 to 1 for normal text and 3 to 1 for large text (24 px, or about 19 px bold) and for interface components such as input borders and icons. I check it in DevTools or Lighthouse and fix the design token, not one element.

### 19. Scenario: a shared link shows no image and the wrong title in Slack. Where do you look?
At the Open Graph tags in the HTML the **server** sends: `og:title`, `og:description`, `og:image` and `og:url`, written with the `property` attribute. The usual causes are a relative `og:image` (it must be an absolute URL) and tags that are added by client-side JavaScript, which those crawlers do not run. That is an argument for server rendering or prerendering the head.

### 20. What is the difference between `async` and `defer`?
A plain script blocks the HTML parser while it downloads and runs. Both attributes download in parallel. `defer` runs after the document is parsed, in source order, so it suits application code. `async` runs as soon as the file arrives, in no fixed order, so it suits independent scripts like analytics. Module scripts are deferred by default.

### 21. Scenario: `document.querySelector('#app')` returns `null` in a script in the head. Why, and how do you fix it?
The script runs when the parser reaches it, before the body exists. I add `defer` (or load it as a module), so it runs once the document is parsed. Moving the tag to the end of the body or waiting for `DOMContentLoaded` also works, but `defer` starts the download earlier. `async` is not a fix, because its timing is unpredictable.

### 22. What does `<dialog>` give you over a div modal?
Opened with `showModal()` it moves the focus inside and keeps it there, closes on Escape, makes the rest of the page inert, has a `::backdrop`, and returns the focus to the opener. A `form` with `method="dialog"` closes it and sets `returnValue`. I name it with `aria-labelledby`. The `open` attribute alone gives a non-modal dialog.

### 23. What are `details` and `template` for?
`details` with a `summary` is a native disclosure widget: keyboard support, the expanded state and find-in-page work without JavaScript, and a shared `name` makes an exclusive accordion. `template` holds markup that is parsed but inert: not rendered, not found by `querySelector`, its images not loaded. I clone `template.content` when I need a copy.

### 24. Scenario: you have ten minutes to check a page's accessibility before a release. What do you do?
Four quick passes. Tab through the page for focus order and visibility. Run Lighthouse or axe for missing names, contrast and ARIA errors. Look at the accessibility tree in DevTools for the main controls: role, name, state. Then zoom to 200% and narrow the window to see that nothing is cut off. Automated tools find roughly a third of the problems, so the keyboard pass matters most.
