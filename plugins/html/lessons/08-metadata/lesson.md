---
id: metadata
title: Metadata and SEO
order: 8
minutes: 11
interviewWeight: 2
topics: [html, seo, metadata, open graph, head]
---

## step head
title: Title, description and canonical
kind: code
lang: html
check: script
minutes: 6

### concept
Nothing in the `<head>` is drawn on the page, yet it decides how the page looks **everywhere else**: in a search result, a browser tab, a bookmark, a shared link.

```html
<title>React developer at Acme Labs – Job board</title>
<meta name="description" content="Remote React developer role at Acme Labs. ₹18–24 LPA, 3+ years of experience. Apply in five minutes.">
<link rel="canonical" href="https://jobs.example.com/jobs/react-developer-acme">
```

- **`<title>`**: the headline of the search result. Put the page's own topic first and the site name last, keep it unique per page and under about 60 characters, or it is cut off.
- **`<meta name="description">`**: the grey text under the headline. It does not affect ranking, but it decides whether people click. Aim for 50 to 160 characters that describe this page.
- **`<link rel="canonical">`**: the one official address of this content. The same page is often reachable as `?utm_source=…`, `?page=1`, with and without a trailing slash; the canonical tells search engines which one to index, so the page does not compete with its own copies. It must be an absolute URL.
- **`<meta name="robots" content="noindex">`** keeps a page (a staging site, search results, a thank-you page) out of search engines.

In a single-page React app these tags are the same for every route unless you set them per page, which is one reason for server rendering or a framework's metadata API.

### interview
The title is the search result's headline, so it is unique per page, specific first and brand last, about 60 characters. The meta description is the snippet under it. The canonical link names the official URL when the same content has several addresses, so search engines do not treat them as duplicates. I use robots noindex for pages that should stay out of the index.

### task
This job page has a title that says nothing, no description and no canonical address. Fix its head:

- a title of 20 to 60 characters that names the role (React developer) and the company (Acme Labs);
- a meta description of 50 to 160 characters that mentions the role;
- a canonical link to `https://jobs.example.com/jobs/react-developer-acme`.

### hints
1. The title should work on its own in a list of search results. Which words would someone searching for this job type?
2. The description is a meta element named description. Its text goes in the content attribute.
3. The canonical is a link element in the head, not a meta. Its rel says what it is and its href holds the full address, starting with https.

## step open-graph
title: A link preview with Open Graph
kind: code
lang: html
check: script
minutes: 5

### concept
When someone pastes your link into WhatsApp, Slack or LinkedIn, the app fetches the page and builds a preview card from **Open Graph** tags:

```html
<meta property="og:title" content="React developer at Acme Labs">
<meta property="og:description" content="Remote · ₹18–24 LPA · 3+ years">
<meta property="og:image" content="https://jobs.example.com/og/react-developer-acme.png">
<meta property="og:url" content="https://jobs.example.com/jobs/react-developer-acme">
<meta property="og:type" content="website">
<meta name="twitter:card" content="summary_large_image">
```

Details that people get wrong:

- Open Graph uses the **`property`** attribute, not `name`. `twitter:card` uses `name`.
- **`og:image` must be an absolute URL** (with `https://`). The app that builds the preview is not on your site, so `/og/card.png` means nothing to it. The usual size is 1200 × 630.
- These crawlers **do not run JavaScript**. Tags added by client-side React are never seen: they must be in the HTML the server sends.
- Without these tags the app guesses, usually badly: a random image, the first text on the page.

### interview
Open Graph meta tags control the preview card when a link is shared: og title, description, image, url and type, written with the property attribute, plus twitter card for large images. The image must be an absolute URL, and the tags must be in the server's HTML because those crawlers do not run JavaScript.

### task
Add a link preview to this job page:

- an Open Graph title (it should name the role), a description, and the type `website`;
- the page's address as `og:url`: `https://jobs.example.com/jobs/react-developer-acme`;
- an image: the file is at `/og/react-developer-acme.png` on the same site. Write the address so that an app outside your site can load it;
- a large-image card for X (Twitter).

### hints
1. Open Graph tags are meta elements, but the attribute that holds og:title is not called name. Read the example again.
2. The image address has to work from anywhere on the internet: it starts with the scheme and the host.
3. The Twitter tag is the odd one: it uses name, and its content for a large image is summary_large_image.
