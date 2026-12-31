---
id: oidc
title: OpenID Connect and single sign-on
order: 8
minutes: 20
interviewWeight: 3
topics: [openid connect, id token, single sign-on, saml]
---

## step id-or-access
title: ID token or access token?
kind: predict
minutes: 5
answer: 0

### concept
OAuth gives an app **access**. It doesn't say who the user is. **OpenID Connect** (OIDC) is a thin layer on top that does: ask for the scope `openid`, and the token response has one more token.

| | ID token | Access token |
|---|---|---|
| Says | who signed in, when, how | what the bearer may do |
| For (`aud`) | the **client** | the **API** |
| Read by | the client, once, at the login | the API, on every call |
| Format | always a JWT | anything: a JWT or a random text |

So: the client **reads** the ID token and never sends it to an API. The client **sends** the access token and never reads it: its content is between the provider and the API, and may change.

"Log in with OAuth" using only an access token was a real hole: an app took any valid access token as a proof of identity, also one that the user had given to *another* app.

OIDC also brings discovery (`/.well-known/openid-configuration`, with all addresses), and the userinfo endpoint for more about the user.

### interview
OAuth is for access, OpenID Connect adds identity. The ID token tells the client who signed in, and its audience is the client. The access token is for the API, and the client treats it as opaque. I don't send ID tokens to APIs, and I don't use an access token as a proof of login, because it may have been issued to another application.

### task
Your web app has finished an OIDC sign-in and holds an ID token and an access token. It now wants to **(1)** show "Welcome, Asha", and **(2)** load her orders from the orders API. Which token is used where?

### choices
1. (1) the ID token, checked by the web app. (2) the access token, sent to the API and not read by the web app.
2. (1) and (2) the ID token, because it says who she is, and the API needs to know that.
3. (1) the access token, decoded in the web app. (2) the access token.
4. (1) the ID token. (2) both tokens, so that the API can compare them.

### why
Each token has one reader, and `aud` names it. The API finds the user in the access token's `sub`. If the orders API accepted ID tokens, then every client that Asha ever signed in to would hold a key to her orders.

## step check-the-id-token
title: Check the ID token
kind: code
lang: javascript
check: script
minutes: 9

### concept
The ID token becomes a session in your app, so a wrong one is a login as somebody else. Check:

- the **signature**, with the provider's published keys, and only the algorithm you expect;
- **`iss`** is the provider, **`aud`** is *your client id*, **`exp`** isn't over;
- **`nonce`**: a random value you sent at the start, like `state`. The provider writes it *into* the token. So an ID token recorded from an earlier login can't be played again. (`state` protects the redirect, `nonce` the token.)

Then find the user. The key is the pair **`iss` + `sub`**: `sub` never changes and is unique at that provider only. The **email** is not a key: people change it, companies reuse addresses, and some providers let users type any address. If you link accounts by email, then only when `email_verified` is `true`, and only for providers you trust to check it.

### interview
I verify the ID token's signature against the provider's JWKS, then issuer, audience equal to my client id, expiry, and the nonce I stored before the redirect. I identify the user by issuer and subject, never by email alone. Linking an existing account by an unverified email is an account takeover: someone registers your address at a careless provider and gets into your account.

### task
Write `createIdTokenCheck({ issuer, clientId, jwksUrl })`. It returns `check(idToken, nonce)`:

- reject unless the token is signed with **ES256** by a key from `jwksUrl`, comes from `issuer`, is meant for `clientId`, has an `exp` that isn't over, and carries exactly this `nonce`;
- resolve with `{ key, name, email }`: `key` is the issuer and the subject as `<iss>|<sub>`, `email` is the address if the provider says it is verified, else `null`.

If no `nonce` was kept (`undefined`), reject as well.

### hints
1. The starter decodes. What did the lesson on JWT say about decode and verify?
2. You have written most of this for access tokens already, together with the remote key set. One claim is new, and the library doesn't know what you expect in it.
3. A missing nonce on both sides is not a match. And `email_verified` must be exactly true: some providers send it as something else, or not at all.

### why
Six different lies from the provider, and each was caught by one line of yours. Note the difference from the access token: here the audience is *you*, the client.

## step enterprise-sso
title: Single sign-on, and SAML in brief
kind: predict
minutes: 6
answer: 3

### concept
**Single sign-on** (SSO): people sign in once, at the **identity provider** (IdP) of their company, and every application trusts it. The company gets one place for passwords, second factors, and for the day somebody leaves.

Two protocols do it:

- **OpenID Connect**: JSON, JWT, HTTP calls. What you just used.
- **SAML 2.0** (2005): the same idea in XML. The IdP sends the browser back with a **form** that posts a signed XML document, the **assertion**, to your **ACS** address. Large companies still ask for it, so business software must have it.

| OIDC | SAML |
|---|---|
| provider | identity provider (IdP) |
| client, relying party | service provider (SP) |
| ID token | assertion |
| `iss`, `aud`, `exp` | Issuer, AudienceRestriction, NotOnOrAfter |
| `nonce` | InResponseTo |
| redirect address | ACS URL |

The famous SAML hole is **signature wrapping**: XML can hold several assertions. The library checks the signature of one, and the application reads another. So: never write it yourself, use a maintained library, and read the user from exactly the element whose signature was verified.

SSO also needs the other direction. When someone leaves, the IdP refuses new logins, but **your** sessions live on. **SCIM** is the usual protocol by which the company creates and deactivates users in your app.

### interview
In SSO the company's identity provider signs people in and my application trusts its signed statement. With OIDC that is an ID token, with SAML a signed XML assertion posted to my ACS endpoint. The checks are the same: signature, issuer, audience, time, and that it answers my own request. For SAML I'd use a proven library because of signature wrapping, or put a broker such as Keycloak in front that speaks SAML outside and OIDC to my app. I'd be open about it: I know the flow, and I haven't run it in production.

### task
A customer uses SAML single sign-on with your product. On Friday they deactivate an employee at their identity provider. On Monday the employee still works in your product, in a browser that was never closed. Why?

### choices
1. The assertion wasn't signed, so your product couldn't notice the change.
2. SAML has no expiry time. With OIDC this could not happen.
3. The identity provider must send every request of the employee to your product, and it forgot to.
4. The assertion is checked only at the login. After that your product's own session decides, and nobody ended it.

### why
Signing in creates **your** session, and from then on nobody asks the identity provider. It is the same with OIDC. So give SSO sessions a sensible maximum, for example a working day, and let the company deactivate users in your product directly (SCIM, or a logout message from the provider). Deactivating a user must also end their sessions and refresh tokens.
