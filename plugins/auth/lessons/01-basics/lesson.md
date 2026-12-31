---
id: basics
title: "Who are you, and may you?"
order: 1
minutes: 14
interviewWeight: 3
topics: [authentication, authorization, web security]
---

## step this-lab
title: How this lab works
kind: read
minutes: 3

### concept
You have probably built a login before. This lab is about the part interviewers ask about next: **how does it break, and how do you know that it doesn't?**

Most exercises give you code that works and has a hole. The checks **use the hole**: they forge a token, change an id in the URL, or send a form from another site. Your job is to close it without breaking the normal user. Every attack is small, runs only against your own code on this computer, and is there to prove the fix.

What is real here:

- **Node, Express and `jose`** (a widely used JWT library) are real, and so is the HTTP between them. SQL injection runs against a real SQLite.
- **Keys, users and secrets** are made up for each check and thrown away.

What is a model:

- **The browser** is a small program with a browser's rules for cookies (`Secure`, `HttpOnly`, `SameSite`) and CORS. Pages have made-up addresses such as `https://shop.test`. It parses HTML with a real parser, but it never runs a script: it tells which ones *would* run.
- **The OpenID provider** (the "Sign in with …" side) is about two hundred lines, speaks the real protocol, and can be told to lie. It has no login page: its user is always signed in and always says yes.
- **Time** stands still until a check moves it, so "after 15 minutes" takes no time.
- MongoDB's query operators, mail and DNS are tiny stand-ins too.

So this lab teaches the ideas and the server code. It doesn't make you a penetration tester, and it is no experience of running a real identity provider such as Keycloak, Auth0 or Entra ID.

### interview
If asked about something you have only practised, say it as it is: "I have built JWT login in Express. I know the OAuth code flow with PKCE well and have written both callbacks and token checks against a test provider, but I haven't operated an identity provider in production." Then explain one attack and its fix in detail. That convinces more than a list of words.

## step unknown-or-not-allowed
title: 401 or 403?
kind: predict
minutes: 4
answer: 2

### concept
Two questions, always in this order:

- **Authentication**: who are you? A password, a session cookie, a token, a fingerprint.
- **Authorization**: may *you* do *this* to *that*? A role, a permission, "is this your invoice?"

HTTP has a status for each, with confusing names:

| Status | Name | Means | The client should |
|---|---|---|---|
| **401** | Unauthorized | I don't know who you are | sign in, or refresh the token |
| **403** | Forbidden | I know you, and you may not | stop: signing in again won't help |
| **404** | Not Found | there is nothing here **for you** | stop |

A 401 comes with a `WWW-Authenticate` header that says how to authenticate, for example `Bearer`.

Why 404 in this table? A 403 on `/invoices/1042` tells a stranger that invoice 1042 **exists**. When the existence itself is private, answer the same 404 as for an id that was never used.

### interview
Authentication is who you are, authorization is what you may do, and I check them separately: 401 when I don't know the caller, 403 when I know them and they lack the right. For objects of other users I prefer a 404, because a 403 confirms that the object exists.

### task
A mobile app calls `GET /invoices/1042` with an access token that is correctly signed and belongs to Ravi. The token **expired two minutes ago**. Invoice 1042 belongs to Meera. What should the API answer?

### choices
1. 403, because the invoice belongs to somebody else.
2. 404, so that Ravi doesn't learn that the invoice exists.
3. 401, because an expired token doesn't prove who is calling.
4. 200, because the signature is valid and two minutes are within reason.

### why
Authentication comes first, and it failed: an expired token proves nothing, so the API never gets to the question whose invoice it is. With the 401 the app knows what to do: refresh the token and try again. Then it gets the 404 for Meera's invoice.

A small tolerance for clocks that differ is normal, but it is seconds, not minutes.

## step closed-by-default
title: Closed by default
kind: code
lang: javascript
check: script
minutes: 7

### concept
The most common hole in real applications isn't clever cryptography. It is a route where somebody **forgot** the check. Broken access control has been at the top of the OWASP Top 10 since 2021.

If each protected route has to ask for protection, forgetting is silent: everything works, for everybody. Turn it around, so that each **public** route has to say so. Then forgetting makes a route too strict, and somebody notices on the first day.

```js
// open by default: the third route is a leak nobody sees
app.get('/orders', requireUser, listOrders);
app.get('/reports', requireUser, listReports);
app.get('/export', exportEverything);

// closed by default
app.get('/health', health);      // public, on purpose, above the line
app.use(requireUser);            // everything below needs a user
```

### interview
I make access closed by default: one global check that every route passes, and an explicit mark for the few public ones. If someone forgets the mark, the route is too strict and we notice at once. If protection is opt-in, a forgotten line is a data leak that nobody sees. A test that calls every route without a token keeps it that way.

### task
`createApp({ routes, findUser })` builds an Express app from a list of routes such as `{ method: 'get', path: '/reports', handler }`. Today a route is protected only when it says `protected: true`, and somebody forgot it. Change it:

- a route is open **only** when it has `public: true`. Every other route needs a user;
- the user comes from `Authorization: Bearer <token>`: `await findUser(token)` gives the user or `null`. Put it on `req.user`;
- no user: **401**, with the header `WWW-Authenticate: Bearer`;
- a route with `role: 'admin'` needs a user with that `role`; other users get **403**;
- public routes work without a token, and also with an old one.

### hints
1. For each route, ask one question first: is it marked public? Everything else goes through the same path, whatever other marks it has or lacks.
2. Write one function that makes the check for a route. It answers 401 when there is no user, then compares the role and answers 403, and only then goes on to the handler. The order matters: without a user there is no role to compare.
3. A missing header, another scheme and an unknown token all end in the same 401.

### why
The new route `/export` in the check has no mark at all, as if somebody had written it in a hurry on a Friday. With the old code it was open. With yours the hurry costs nothing.
