---
id: project
title: "Project: a login service"
order: 14
minutes: 45
interviewWeight: 3
topics: [authentication, oauth, refresh token, openid connect]
project: true
---

## step tokens
title: "Part 1: the token service"
kind: code
lang: javascript
check: script
minutes: 14

### concept
Time to put it together. You build a small login service in three parts: the tokens, the routes with password login, and "Sign in with a provider". Nothing in it is new. What is new is that you decide where each rule goes.

The plan, as you would draw it on a whiteboard:

```text
browser  ── POST /login ──▶  service   access token (5 min) in the body
                                       refresh token (30 days) in a cookie
browser  ── GET /notes/7 ─▶  service   Authorization: Bearer <access token>
browser  ── POST /refresh ▶  service   cookie in, new access token and new cookie out
```

Part 1 has no HTTP: one module that makes and checks tokens. It is easy to test, and the routes will not have to know how a family works.

### interview
I separate the token service from the HTTP layer. It issues a short signed access token and a rotating refresh token, verifies the first without a lookup, and looks up the second. The routes only translate: cookies in and out, status codes. So the security rules can be tested without a server.

### task
Write `createTokens({ key, issuer, audience, store })`. `key` is `{ kid, privateKey, publicKey }` for ES256, `store` is the table from the refresh lesson: `insert({ hash, family, userId, expiresAt })`, `find(hash)` (with `used` and `revoked`), `markUsed(hash)` (`true` for the first caller only) and `revokeFamily(family)`.

- `issue(userId)` resolves with `{ access, refresh }`: a JWT with the type `at+jwt`, the `kid`, issuer, audience, `sub` and a life of **5 minutes**, and a random refresh token of a new family that lives **30 days**;
- `verify(access)` resolves with the user id, or rejects;
- `refresh(token)` resolves with `{ userId, access, refresh }` in the same family. A reused token ends its family. It rejects for everything that isn't a living token;
- `revoke(token)` ends the family of a refresh token (for the logout). An unknown one is no error.

### hints
1. You wrote both halves in earlier lessons. Look at your solutions for "Check the claims" and "Catch the thief" again.
2. Issuing and refreshing do the same thing at the end: make a pair for a user in a family. The difference is where the family comes from.
3. The verification needs the same list as before: issuer, audience, algorithm, type, and the claims that must be there.

### why
The routes in part 2 will get this object and nothing else. If you change the storage or the key rotation later, they won't notice.

## step login-service
title: "Part 2: the routes"
kind: code
lang: javascript
check: script
minutes: 15

### concept
Now the HTTP side, for a single-page app at the same origin. The decisions:

- the **access token** goes to the page in the JSON body, and the page keeps it in memory;
- the **refresh token** goes into a cookie that no script can read. No other route needs it, and no other site should cause a refresh, so it can be stricter than a session cookie: `SameSite=Strict`;
- when a refresh fails, **clear the cookie**: it will never work again;
- answers with tokens say `Cache-Control: no-store`.

### interview
Login returns a short access token in the body, kept in memory, and sets the refresh token as an HttpOnly, Secure, SameSite=Strict cookie. The refresh route rotates it. When reuse is detected, the family is revoked and the cookie cleared, so both sides must sign in again. Logout revokes the family on the server. The resource routes check the token and then the owner in the query.

### task
Write `createApp({ checkPassword, tokens, notes })` with Express. `tokens` is part 1 (a finished one is there, in case yours differs). `await checkPassword(email, password)` gives `{ id }` or `null`. `await notes.findOne({ id, ownerId })` gives a note or `null`.

- `POST /login` (JSON): 200 with `{ access }`, and the refresh token in the cookie `__Host-refresh`. A wrong login, or values that aren't texts: 401;
- `POST /refresh`: 200 with `{ access }` and the new cookie; else 401, and the cookie is cleared;
- `POST /logout`: ends the family, clears the cookie, 204, also when nobody was signed in;
- `GET /notes/:id` with `Authorization: Bearer <access>`: the caller's note. 401 without a good token, 404 for a note of somebody else.

The cookie should live as long as the token, 30 days.

### hints
1. Three routes set or clear the same cookie. Keep its flags in one place, and remember that clearing needs the same ones.
2. The token service rejects for a bad token. In a route, that becomes a 401, not a 500.
3. The note's query has two conditions. One comes from the address, the other from the token.

### why
The theft in the check played out as planned: the thief was faster, and the user's next refresh ended both. This is a login service you can draw and defend in an interview. Say what you would add for production: rate limits, a second factor, an audit log, key rotation.

## step sign-in-with
title: "Part 3: sign in with a provider"
kind: code
lang: javascript
check: script
minutes: 16

### concept
The last part connects your service with an OpenID provider. The user leaves your site and comes back, so you need a memory for the time between, the **transaction**: `state`, `nonce`, the PKCE `verifier`, and where the user wanted to go.

It lives on the server, and a cookie holds its random id. Which `SameSite`? The way back is a link **from the provider's site**: `Strict` would keep the cookie at home, and every sign-in would fail. It must be `Lax`.

The way back, in order:

1. Take the transaction out of the store (once), and check its age.
2. Compare the `state`, look for an `error`.
3. Exchange the code with the verifier.
4. Verify the ID token: signature, issuer, audience, time, `nonce`.
5. Find or create the user by issuer and subject.
6. Now it is a login like any other: the same tokens, the same cookie.

### interview
The start route creates state, nonce and a PKCE verifier, keeps them on the server under a random id in a short-lived Lax cookie, and redirects. The callback takes the transaction once, checks the state, exchanges the code, verifies the ID token with the nonce, and maps issuer plus subject to a local user. From there it issues our own tokens, so the rest of the system doesn't care how somebody signed in.

### task
Write `createApp({ provider, redirectUri, pending, users, tokens })`:

- `provider` has `issuer`, `clientId` (a public client, no secret), `authorizeUrl`, `tokenUrl` and `jwksUrl`. `pending` is a `Map` for the transactions. `await users.findOrCreate({ key, name, email })` gives `{ id }`, with `key` as `<iss>|<sub>` and `email` only if verified, else `null`;
- `GET /signin?returnTo=/path` starts, with the scope `openid email`. The cookie `__Host-tx` holds the id of the transaction;
- `GET /callback` finishes: it sets the cookie `__Host-refresh` as in part 2 and redirects to `returnTo`, which must be a path of this site (else `/`);
- anything wrong is a **400** without the refresh cookie and without a new user. A wrong `state` stops **before** the token request;
- a transaction works **once** and for **10 minutes**, whatever the browser does with its cookie: the server decides.

`cookie-parser` and `jose` are there. The service runs at `https://app.test`.

### hints
1. Everything you need is in four earlier solutions: the start and the callback of the OAuth lesson, the ID token check, and the safe return address.
2. Wrap the whole callback, so that every rejection becomes the same 400. Take the transaction out before the first check, not after the last one.
3. The remote key set remembers its keys, so make it once for the app.
4. If the browser arrives at the callback without its transaction, look at the SameSite value of that cookie.

### why
Eight ways to come back with something wrong, and none of them left a cookie or a user behind. You have now written both sides of what a login library does. In a project, use the library (`openid-client`, or your framework's own), and use what you know here to set it up, and to review it.
