---
id: browser
title: "Attacks through the browser: CSRF, CORS, XSS"
order: 10
minutes: 39
interviewWeight: 3
topics: [csrf, cors, xss, content security policy, security headers]
---

## step what-cors-does
title: What CORS does, and what it doesn't
kind: predict
minutes: 6
answer: 3

### concept
Browsers have the **same-origin policy**: a script on `https://evil.test` may not **read** answers from `https://shop.test`. An origin is scheme + host + port, so `https://app.shop.test` is already another one.

**CORS** is not a protection you switch on. It is a way to **loosen** that rule: with `Access-Control-Allow-Origin` the server tells the browser which other origins may read.

Before a request that a plain HTML form couldn't make (a `PUT`, a JSON body, an `Authorization` header), the browser asks first: the **preflight**, an `OPTIONS` request. Without a yes, the real request is never sent.

A request that a form **could** make (`GET`, or `POST` with form or plain text content) is sent **without asking**. The server does the work. Only the answer is hidden from the script.

And CORS exists **only in browsers**. curl, another server or a mobile app never heard of it.

| CORS decides | CORS doesn't |
|---|---|
| whether a script of another origin may read an answer | who may call your API |
| whether a non-simple request is sent at all | stop a form or a simple POST (that is CSRF) |

### interview
CORS relaxes the same-origin policy, it isn't access control for my API. It tells browsers which other origins may read responses, and curl ignores it. Simple requests are sent anyway and only the answer is hidden, so CORS doesn't replace CSRF protection. I allow exact origins, and never reflect any origin together with credentials.

### task
`https://shop.test` sends no CORS headers at all. Its session cookie has `SameSite=None`. A script on `https://evil.test` runs in the browser of a signed-in customer:

`fetch('https://shop.test/newsletter/unsubscribe', { method: 'POST', credentials: 'include' })`

What happens?

### choices
1. The browser doesn't send the request, because CORS isn't allowed.
2. It sends a preflight, gets no permission, and stops.
3. The server gets the request without the cookie, and answers 401.
4. The server gets the request with the cookie and does the work. The script gets an error and can't read the answer.

### why
A `POST` without a special header or content type is a **simple request**, so there is no preflight. The customer is unsubscribed, and the red CORS error in the console appears *after* that. If the endpoint demanded JSON, or an own header, the browser would have asked first. With `SameSite=Lax` the cookie would have stayed at home.

## step foreign-form
title: A form on another site
kind: code
lang: javascript
check: script
minutes: 8

### concept
**CSRF** (cross-site request forgery) uses the browser's helpfulness: it adds your cookies to requests to your bank, whoever caused them. A page with a hidden form that submits itself is enough.

It needs two things: the login travels **by itself** (a cookie; a token in an `Authorization` header doesn't), and the request **changes** something.

The defence has layers:

1. **`SameSite=Lax`** or `Strict` on the cookie stops other **sites**. But `blog.shop.test` is the *same site* as `shop.test`. One weak subdomain, and Lax doesn't help. Some logins inside other pages even need `None`.
2. **Check where it comes from.** Browsers send the **`Origin`** header with every POST, and a page can't forge it. Compare it, whole, with your own origin.
3. Or a **CSRF token**: a random value in your form that another site can't read. Frameworks have it built in.

And one rule under all of them: **`GET` never changes anything**. A link, an image or a prefetch is a `GET`, and Lax sends cookies with links.

### interview
CSRF works because the browser attaches cookies automatically. I set SameSite=Lax or Strict, keep GET requests free of side effects, and check the Origin header, or use a CSRF token, for every request that changes something. SameSite alone isn't enough, because subdomains count as the same site. An API that only takes bearer tokens from a header isn't affected.

### task
The transfer route of this small bank works for its own page and for everybody else's. Fix `createApp({ origin, sessions, transfer })`:

- a transfer is a `POST`. Another method on `/transfer` changes nothing (404 or 405);
- a request that changes something must have an `Origin` header that is **exactly** `origin`; else **403**, and nothing happens. That includes a missing one;
- protect every route that changes something, also those that come later: reading (`GET`, `HEAD`) works from everywhere.

### hints
1. The route listens to every method. Which one do links and images use?
2. Compare whole texts. What does "starts with" say about an address like shop.test.evil.test?
3. One small middleware before the routes can look at the method and the header. Then nobody has to remember it for the next route.

### why
The form on `blog.shop.test` carried the cookie, `SameSite` or not, and your check of the origin still stopped it. Express has no CSRF protection of its own, and the old `csurf` package is no longer maintained, so a middleware like this is worth remembering. Browsers also send `Sec-Fetch-Site`, which says the same thing in one word.

## step cors-list
title: Allow two origins, not all of them
kind: code
lang: javascript
check: script
minutes: 8

### concept
Your front end lives on `https://app.shop.test`, the API on `https://api.shop.test`, and the cookie must go along. The browser refuses `*` together with credentials. So people write what the web told them:

```js
// "fixes" the CORS error, and removes the protection
res.set('Access-Control-Allow-Origin', req.headers.origin);
res.set('Access-Control-Allow-Credentials', 'true');
```

It means: *every site may read, as the signed-in user*. That is worse than `*`.

Do it like this:

- A **list of exact origins**. No "ends with", no regex with a forgotten dot. And not the text `null`: a sandboxed frame anywhere can send that one.
- An origin that isn't on the list gets **no** `Access-Control-Allow-Origin` at all.
- **`Vary: Origin`**, always, because the answer now depends on the request. Otherwise a cache gives the answer for one origin to another.
- The **preflight** comes without cookies or tokens. So it must be answered **before** the login check, or it gets a 401 and nothing works.

### interview
With credentials I can't use the wildcard, so I compare the Origin header with a list of exact values and echo it only on a match, with Vary: Origin. Reflecting any origin with credentials lets every website read my users' data. The CORS middleware runs before authentication, because the browser sends the preflight without credentials.

### task
Write the middleware `cors({ origins, methods, headers })`. `origins`, `methods` and `headers` are lists. The browser sends cookies along.

- For an origin on the list: allow it, with credentials;
- a preflight (`OPTIONS` with `Access-Control-Request-Method`) from such an origin gets **204** with the methods and headers, and never reaches the routes;
- another origin gets no permission. The request itself goes on as usual: it may be curl or your own page;
- every answer has `Vary: Origin`.

### hints
1. What does the starter say to an origin it has never seen?
2. Two headers go on every answer to an allowed origin, two more only on the preflight.
3. A request without an Origin header is not a mistake. Leave it alone and go on.

### why
The page on `evil.test` got no permission and could read nothing, and its `PATCH` was never sent. Notice what you did *not* build: a protection against curl. That is the job of the login.

## step three-contexts
title: "XSS: escape for the right place"
kind: code
lang: javascript
check: script
minutes: 9

### concept
**XSS** (cross-site scripting): text from a user is put into a page, and the browser takes it for code. The script then runs **as your page**: it can read what the user sees and do what the user can do.

The cure is output encoding, and it depends on **where** the text goes:

| Place | Danger | Cure |
|---|---|---|
| Between tags | `<img src=x onerror=…>` | escape `& < >` |
| In an attribute | `" onfocus="…` | put it in quotes, and escape the quotes too |
| In a link address | `javascript:…` has nothing to escape | allow only `https:` and `http:` |
| In a `<script>` | `</script>` ends it, even inside a string | JSON with `<` written as `\u003c` |

Escape when you **write the page**, not when you save. The same name also goes into a mail and a PDF, and there `&amp;` is wrong.

React escapes the first two for you. The rest stays yours: `dangerouslySetInnerHTML`, `href={userInput}`, and JSON that you put into the page on the server. If users may write real HTML, run it through a sanitizer with an allow-list, such as DOMPurify.

### interview
XSS is user input that ends up as code in the page. The fix is context-aware output encoding, which templates and React do for text and attributes. The gaps are javascript: links, dangerouslySetInnerHTML and data in inline scripts, so there I check the URL scheme, sanitize, and escape the less-than sign in JSON. On top I set a Content Security Policy, as a second line and not as the fix.

### task
`renderProfile({ name, website, bio })` returns a page. All three texts come from the user. Make it safe **and** keep the texts as the user wrote them: a person called `Tom & <b>Jerry</b>` must see exactly that.

- name and bio appear in the page as text, the name also in the `title` attribute;
- the link points to `website` if it is an `http:` or `https:` address, else to `#`;
- `window.profile` still holds the three original values.

### hints
1. Go through the template and write down, for each place, which of the four rows of the table it is. There are three kinds here.
2. One small function that replaces five characters covers the text and the attribute. The ampersand has to come first.
3. For the link, let the URL class read the address, and then look at the protocol. An address it can't read is not a good one either.
4. JSON has another way to write any character: a backslash, the letter u and its four hex digits. The value stays the same, and the HTML parser sees no tag.

### why
A real HTML parser read your page and found one script: yours. A list of bad words would have missed `java&#9;script:`, and it would have changed Tom's name.

## step content-policy
title: A second line of defence
kind: code
lang: javascript
check: script
minutes: 8

### concept
One day somebody forgets to escape. A **Content Security Policy** (CSP) is a response header that tells the browser which scripts may run at all, so that the injected one doesn't.

A list of allowed hosts sounds natural and is weak: big CDNs host scripts that can be abused. The policy recommended today uses a **nonce**: a random value, new for **every response**, in the header and on your own script tags.

```text
Content-Security-Policy: script-src 'nonce-mF3k…'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'
<script nonce="mF3k…">…</script>
```

An injected `<script>` doesn't know the nonce, and `onerror="…"` attributes and `javascript:` links can't have one. `'unsafe-inline'` would allow them all again.

`frame-ancestors 'none'` stops **clickjacking**: your page in an invisible frame under a "You have won" button.

The other headers worth having:

- **`Strict-Transport-Security`** (HSTS): the browser uses only HTTPS for this host from now on.
- **`X-Content-Type-Options: nosniff`**: don't guess that an uploaded text is a script.
- **`Referrer-Policy: strict-origin-when-cross-origin`**: don't send full addresses to other sites.
- Take **away** `X-Powered-By`.

In a project, use `helmet` for Express. To introduce a CSP on an old site, start with `Content-Security-Policy-Report-Only` and read the reports.

### interview
CSP is defence in depth against XSS: the page escapes its output, and the policy stops what slips through. I use a nonce per response, no unsafe-inline, object-src and base-uri none, and frame-ancestors against clickjacking. On an existing site I start in report-only mode. I also send HSTS and nosniff. In Express that is helmet, with the nonce added.

### task
Write the middleware `securityHeaders()`:

- a new random nonce for each response, in `res.locals.nonce` (the page's template uses it) and in the policy;
- the policy lets **only** scripts with the nonce run, forbids plugins (`object-src`) and `<base>` tags (`base-uri`), and lets nobody frame the page;
- HSTS for at least one year, `nosniff`, a `Referrer-Policy` that keeps paths away from other sites, and no `X-Powered-By`.

### hints
1. When does the starter make its random value: once, or once per response? What can an attacker do with a nonce that they have already seen?
2. Which word in the starter's policy allows every inline script again?
3. One year has 31,536,000 seconds. The powered-by header is already set when your middleware runs, so it can be removed there.

### why
The page in the check has a real XSS hole, and the injected scripts didn't run. The hole is still there: fix it as well. A policy limits the damage, and it can't stop an injected form or a fake login text.
