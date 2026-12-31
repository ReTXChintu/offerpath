---
id: refresh
title: Refresh tokens, and where a browser keeps tokens
order: 6
minutes: 23
interviewWeight: 3
topics: [refresh token, token rotation, reuse detection, token storage]
---

## step use-once
title: A refresh token works once
kind: code
lang: javascript
check: script
minutes: 9

### concept
Short access tokens would mean a login every ten minutes. So the client also gets a **refresh token**: it lives for weeks, goes to **one** place only (the token endpoint), and gives a new access token.

It is the most valuable thing the client has, so:

- It is a **random text, not a JWT**. The server looks it up anyway, and that is the point: what is looked up can be revoked.
- The table holds its **hash**, for the same reason as with reset links.
- **Rotation**: each use gives a new refresh token and kills the old one. A copied token is worth something only until the real client refreshes again.

Rotation has a race inside. Two requests with the same token arrive together. Both look it up, both see "not used yet", and both get a new one. Reading and then writing isn't enough: the database must decide who was first, **in one step**:

```sql
UPDATE gift_cards SET spent = true WHERE code = $1 AND NOT spent;
-- 1 row changed: it was me. 0 rows: somebody was faster.
```

### interview
The access token is short and stateless, the refresh token is long, opaque and stored as a hash, so I can revoke it. Each refresh rotates it: the client gets a new one and the old one is dead. Marking it as used must be one atomic update, because otherwise two parallel requests can both succeed with the same token.

### task
Write `createRefreshTokens({ store })`:

- `issue(userId)` resolves with a new token (at least 128 random bits) that lives **30 days**;
- `refresh(token)` resolves with `{ userId, token }`, where `token` is the next one, or rejects with an `Error` for an unknown, used or expired token.

`store` is the table: `insert({ hash, userId, expiresAt })`, `find(hash)` (the row or `null`), and `markUsed(hash)`, which resolves with `true` **only for the first** caller. The token itself must not be in the table.

### hints
1. The starter never says "this one has been used". Which function of the store does, and what does its answer mean?
2. Looking at the row's own `used` field first and deciding from that leaves a gap between looking and writing. Let the answer of the marking decide.
3. The new token is made the same way as the first one, for the user in the row.

### why
Two parallel calls, and only one got a new token. If your real application has several browser tabs that refresh at the same moment, this will show up as random logouts. The usual answers are one refresh at a time in the client, or a grace period of a few seconds on the server.

## step catch-the-thief
title: Catch the thief with rotation
kind: code
lang: javascript
check: script
minutes: 8

### concept
Rotation alone has a hole. Malware copies the refresh token and uses it **first**. The thief gets a new one, and the real user's next refresh fails: they sign in again and think nothing of it. The thief stays, for weeks.

But look at what the server saw: **the same token, twice**. One of the two is a thief, and it can't know which. So it ends **both**:

- All tokens that come from one login form a **family**. Each new one inherits the family of the one before.
- When a **used** token comes back, the server revokes the whole family. The thief's fresh token dies too, and the user signs in again: a new login, a new family.

This is **reuse detection**. OAuth 2.1 wants refresh tokens of browser and mobile apps to be rotated like this, or bound to the client's key.

Other logins of the same user (the phone, the laptop) are other families, and go on.

### interview
Every login starts a token family, and each rotation stays in it. If a refresh token comes back that was already used, either the user or a thief has an old copy, and I can't tell which, so I revoke the whole family and that device has to sign in again. Then a stolen token is useful only until one of the two refreshes for the second time. It is also worth an alert, or a mail to the user.

### task
Add families to the code from the last step:

- `issue(userId)` starts a new family (any random id), saved in the row as `family`;
- `refresh(token)` gives a token of the same family;
- a used token comes back: `await store.revokeFamily(family)`, then reject. No token of that family may work after that;
- a token of a revoked family is refused (its row says `revoked: true`);
- other logins of the same user keep working.

### hints
1. What does it mean when the marking says "you are not the first"? Today the function only refuses. What else does it know at that moment?
2. A family id is made in one place and handed on in the other. So making a row needs to know the family.
3. The thief's newest token was never used, so its marking succeeds. Something else in its row must stop it.
4. A race: the revocation can arrive while another refresh is between its check and its insert. Look at the family again after you have marked the token.

### why
The thief was faster, and still lost the account within one refresh of the user. In a real database, do the marking, the check and the insert in **one transaction**, so that no token slips into a family that is being revoked.

## step where-to-keep-tokens
title: Where should the browser keep them?
kind: predict
minutes: 6
answer: 2

### concept
Every place in a browser has a weakness:

| Place | A script in the page (XSS) | Other sites (CSRF) | After a reload |
|---|---|---|---|
| `localStorage` | **reads and sends it away** | can't use it | still there |
| a variable in memory | harder to find, but possible | can't use it | gone |
| cookie with `HttpOnly` | can't read it, **can use it** while the page is open | needs `SameSite` and an origin check | still there |

No place survives XSS unharmed: a script in your page can call your API as the user, wherever the token is. The difference is what it can **take away**. A token from `localStorage` works on the attacker's computer for weeks. With an `HttpOnly` cookie, it is over when the tab is closed.

The pattern recommended today for browser apps with their own server is the **backend for frontend (BFF)**: the server keeps the OAuth tokens, the browser gets only a session cookie, and the server adds the access token when it calls the APIs. The browser never sees a token at all.

Without such a server: the access token in memory, and the refresh token in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie that only the refresh route reads.

### interview
I'd rather not give the browser tokens at all: a backend for frontend holds them, and the browser has an HttpOnly session cookie. If there is no such server, the access token stays in memory and the refresh token in an HttpOnly, Secure, SameSite cookie. Not localStorage, because any script on the page, also one from a compromised dependency, can read it and send it away. An HttpOnly cookie doesn't stop XSS, but the attacker can't take the token home.

### task
Your single-page app has its own Node server and calls three internal APIs with OAuth access tokens. It loads a chat widget from another company. The team wants users to stay signed in for two weeks. Which design would you propose?

### choices
1. Both tokens in `localStorage`, encrypted with a key in the JavaScript bundle.
2. Both tokens in cookies without `HttpOnly`, so that the app can add the access token to its requests.
3. The Node server keeps the tokens. The browser gets an `HttpOnly`, `Secure`, `SameSite` session cookie, and the server calls the APIs.
4. The access token in the URL of each request, so that it is never stored.

### why
The chat widget is somebody else's code in your page. With the third design it finds no token to take. A key in the bundle is public, so encrypting with it hides nothing. URLs end up in logs, in the history and in the `Referer` header.
