---
id: oauth
title: OAuth 2.1, step by step
order: 7
minutes: 39
interviewWeight: 3
topics: [oauth, oauth 2.1, pkce, authorization code flow, client credentials, scopes]
---

## step which-flow
title: Four roles, and which flow
kind: predict
minutes: 6
answer: 1

### concept
OAuth answers one question: how can an app use **my** data at another service **without my password**?

| Role | In "a print shop prints my cloud photos" |
|---|---|
| **Resource owner** | me |
| **Client** | the print shop's app |
| **Authorization server** | the cloud's login and consent page; it issues tokens |
| **Resource server** | the photo API; it accepts tokens |

A **confidential** client can keep a secret (a server). A **public** client can't: a mobile app or a page in the browser is in the user's hands, and so is everything in it.

**OAuth 2.1** collects the lessons of ten years (the same advice is in RFC 9700, the security best practice for OAuth 2.0). What is left is short:

- **Authorization code with PKCE**: whenever a *person* is there. Web, mobile, desktop.
- **Client credentials**: when a *service* calls a service, with no person.
- **Refresh token**: to go on without asking again.
- (The *device flow* is for a TV: you type a code on your phone.)

And two flows are gone:

- **Implicit**: the token came back in the URL, where history, logs and scripts saw it.
- **Password grant**: the user typed their password into the *client*. That is exactly what OAuth was made to avoid, and it makes a second factor impossible.

### interview
For anything with a user I use the authorization code flow with PKCE, for public and confidential clients alike. For service to service I use client credentials. The implicit flow and the password grant are gone in OAuth 2.1: the first put tokens into URLs, the second gave the user's password to the client. OAuth is about delegated access. For login, OpenID Connect adds the ID token on top.

### task
Three things need tokens: **(a)** a React app in which people sign in, **(b)** a nightly job that copies invoices from the billing API to the archive API, and **(c)** a new mobile app, for which a colleague proposes to show an own login form and send the password to the token endpoint. What do you choose?

### choices
1. (a) implicit, (b) client credentials, (c) the password grant, since it is our own app.
2. (a) code with PKCE, (b) client credentials, (c) code with PKCE in the system browser.
3. (a) code with PKCE, (b) code with PKCE for a technical user, (c) the password grant.
4. (a) and (c) client credentials with the secret in the app, (b) client credentials.

### why
A person is there in (a) and (c), so both use the code flow. The mobile app opens the **system browser**, so it never sees the password, and single sign-on, passkeys and a second factor work. No person is there in (b). A secret inside an app isn't one: anybody can unpack it.

## step start-sign-in
title: "PKCE, part 1: leave with a promise"
kind: code
lang: javascript
check: script
minutes: 8

### concept
The code flow sends the browser to the provider and back:

```text
1. app      → browser   go to /authorize?…&state=S&code_challenge=C
2. browser  → provider  the user signs in and agrees
3. provider → browser   go to https://app.test/callback?code=X&state=S
4. app      → provider  POST /token  code=X & code_verifier=V
5. provider → app       access token
```

The code `X` travels through the browser, so it may be seen: in a log, in the history, by a bad app on the phone that registered the same address. **PKCE** (say "pixie") makes a stolen code useless:

- Before leaving, the app makes a random secret, the **verifier** `V`, and keeps it.
- It sends only the **challenge** `C = base64url(SHA-256(V))`.
- To redeem the code, it must show `V`. The provider hashes it and compares. The thief has `X`, and maybe `C`, but nobody can go back from `C` to `V`.

**`state`** protects the other direction: it ties the answer to *this* browser. Without it, an attacker can feed you **their** code, so that you upload your photos into their account.

### interview
PKCE binds the code to the client that started the flow. The app sends the SHA-256 hash of a random verifier at the start and shows the verifier when it redeems the code, so an intercepted code is worthless. State is a random value kept in the user's session and compared on return. It stops CSRF on the callback, where an attacker makes you finish their login. PKCE isn't only for mobile: OAuth 2.1 wants it for every client.

### task
Fix `startSignIn({ authorizeUrl, clientId, redirectUri, scope })`. It returns

- `url`: where to send the browser, with `response_type=code`, `client_id`, `redirect_uri`, `scope`, `state`, `code_challenge` and `code_challenge_method=S256`;
- `transaction`: `{ state, verifier }`, which the server keeps until the user comes back.

State and verifier are random and new each time. The verifier has 43 to 128 characters and must not leave the server at this point.

### hints
1. Compare what the starter sends with the drawing. Which value should only leave in step 4?
2. The challenge is the SHA-256 of the verifier's text, written in base64url. 32 random bytes in base64url have exactly 43 characters.
3. Build the address with `URL` and its `searchParams`, so that spaces and slashes are encoded for you.

### why
The checks went to the provider with your address, got a code, and redeemed it with your verifier. The provider refuses `plain` challenges, as OAuth 2.1 servers do, since there the challenge *is* the verifier.

## step callback
title: "PKCE, part 2: come back, and trust nothing"
kind: code
lang: javascript
check: script
minutes: 9

### concept
The callback address is **public**. Anybody can open it with any parameters, so everything in it is a claim until you have compared it with what you kept.

1. Is there a **transaction** for this browser at all? If not, nobody here started a sign-in.
2. Is the **`state`** the one you kept? Beware of `undefined === undefined`: an address without a state and a missing transaction look equal.
3. Did the provider send an **`error`**, such as `access_denied`? The user pressed "No". That is normal.
4. Does **`iss`** name the provider you sent the user to? With several providers, an attacker's one could otherwise mix up the answers (RFC 9207).
5. Only now redeem the code: a **form-encoded** `POST` from server to server, with the verifier and the same `redirect_uri`.

A code works once, and for about a minute.

(A provider that enforces PKCE would refuse a foreign code even without your `state` check, because the verifier doesn't fit. Do both: the state costs one comparison, stops the request before it is sent, and doesn't rely on how careful the provider is.)

### interview
In the callback I first compare the state with the one in the user's session, and check that a session exists at all. Then I look for an error, check the issuer, and exchange the code with the verifier in a server-to-server request. The transaction is used once. If anything doesn't match, I stop before calling the token endpoint.

### task
Write `finishSignIn(callbackUrl, transaction, { issuer, tokenUrl, clientId, redirectUri })`:

- `callbackUrl` is the full address the browser came back to. `transaction` is `{ state, verifier }`, or `null` if this browser never started a sign-in;
- reject, **without calling the token endpoint**, when there is no transaction, when the `state` is missing or another one, when `iss` isn't `issuer`, or when the provider sent an `error` (its name must be in the message);
- else exchange the code and resolve with the token response as an object;
- a status that isn't OK is an `Error` too.

### hints
1. Write the checks in the order of the list above. Each one throws, and the request comes last.
2. If both sides are missing, they are equal. Ask first whether the transaction exists and has a state.
3. The token endpoint reads a form, not JSON. A `URLSearchParams` as the body of fetch sets the right content type. It needs the grant type, the code, the redirect address, the client id and the verifier.

### why
Every wrong callback stopped before the token request. In a server, delete the transaction from the session as soon as you have read it, so that a second visit to the same address finds nothing.

## step service-token
title: Service to service
kind: code
lang: javascript
check: script
minutes: 8

### concept
In the **client credentials** flow the service itself is the user: it sends its id and secret to the token endpoint and gets an access token. No browser, no refresh token: it can simply ask again.

The mistakes here are about traffic, not cryptography:

- a **new token per request** doubles your latency, and the provider will limit you;
- **waiting for the 401** makes one request fail in each period;
- after a pause, **fifty parallel requests** find no token and all ask for one.

So keep the token, renew it **a little before** it expires, and let everybody who needs it at that moment wait for the **same** request. That is a cache of a *promise*, not of a value. And don't cache a failure.

The secret comes from a secret store, not from the code. Better still is no shared secret: `private_key_jwt`, mutual TLS, or the workload identity of your cloud.

### interview
A service gets its token with client credentials and caches it until shortly before it expires, so there is no token request per call and no failed request at the end of its life. Concurrent callers share one pending request by caching the promise, and a failed request isn't cached. Each service has its own client with only the scopes it needs.

### task
Write `createServiceToken({ tokenUrl, clientId, clientSecret, scope })`. It returns `getToken()`, which resolves with an access token:

- a form-encoded `POST` with `grant_type=client_credentials`, the id, the secret and the scope;
- the same token is used until **30 seconds** before it expires (`expires_in` is in seconds);
- parallel calls share one request;
- a failed request rejects, and the next call tries again.

### hints
1. What do you have to remember between two calls, and until when is it good?
2. If you store the promise at the moment you send the request, a second caller finds it, although the answer isn't there yet.
3. A promise that rejected would be remembered as well. Forget it when it fails.

### why
Fifty callers, one request. The same pattern helps wherever many callers need one slow value: it is often called "single flight".

## step scopes
title: A scope limits the app, not the user
kind: code
lang: javascript
check: script
minutes: 8

### concept
A **scope** says what the *app* may do in my name: `photos:read` for the print shop. It never gives **me** a right I didn't have. So an API asks two questions, and both must be yes:

1. Did the user allow **this app** to do that? → the scope in the token
2. May **this user** do that to **this object**? → your own data

An app with `photos:delete`, used by me, still can't delete *your* photos.

The scope claim is **one text with spaces**: `"photos:read photos:tag"`. Searching for a piece of that text is a trap: `"photos:read-metadata"` contains `photos:read`.

A missing scope is a **403** and says so in a header:

```text
WWW-Authenticate: Bearer error="insufficient_scope", scope="photos:delete"
```

A good client then asks the user for more, instead of showing "Something went wrong".

### interview
Scopes limit what the client application may do on behalf of the user. They don't replace the user's own permissions: the effective right is the intersection, so the API checks the scope and then the ownership. I split the scope claim at spaces and compare whole names. A missing scope is a 403 with insufficient_scope, a bad token is a 401.

### task
Fix `createApp({ verify, notes })`. `await verify(token)` gives the claims (`sub`, `scope`) or throws. `notes` is a `Map` of `id → { id, ownerId, text }`.

- `GET /notes` needs the scope `notes:read` and lists the **caller's** notes;
- `DELETE /notes/:id` needs `notes:write` and answers 204; for a note that doesn't exist or belongs to somebody else, **404**;
- without a good token: **401**. Without the scope: **403**, with the header shown above and the name of the missing scope.

### hints
1. Look at how the starter searches for the scope. Which longer scope would it also accept?
2. The delete route trusts the scope alone. Which second question is missing?
3. One function that takes the needed scope and returns a middleware can do the token and the scope for both routes. The ownership stays in the handler.

### why
The app with `notes:write` could delete everybody's notes before. The scope was right, and the check on the object was missing. That second check is the subject of the lesson on access control.
