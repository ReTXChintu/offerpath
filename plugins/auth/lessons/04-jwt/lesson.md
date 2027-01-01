---
id: jwt
title: JWT, properly
order: 4
minutes: 26
interviewWeight: 3
topics: [jwt, json web token, alg confusion, token validation]
---

## step signed-not-secret
title: Signed is not secret
kind: predict
minutes: 4
answer: 1

### concept
A JWT has three parts with dots between them:

```text
eyJhbGciOiJFUzI1NiJ9 . eyJzdWIiOiJ1MSIsInJvbGUiOiJhZG1pbiJ9 . MEUCIQDk…
header                 payload (the claims)                   signature
```

The first two are JSON in **base64url**. That is an *encoding*, like writing a word in capitals: everybody can turn it back, without any key. Paste a token into a decoder and read it.

The **signature** covers the header and the payload. It proves two things: who made the token, and that nobody has changed a character since. It hides nothing.

The usual claims: `iss` (who made it), `sub` (whom it is about), `aud` (for whom it is meant), `exp` (until when), `iat` (made when), `jti` (its own id).

(There is an encrypted kind, JWE. You will rarely meet it.)

### interview
A JWT is signed, not encrypted. Anybody who holds it can read the payload, so I put only ids and permissions in it, no personal data. The signature means I can trust the content without asking the issuer, once I have verified it. The API that reads a token without verifying it, with decode instead of verify, is a classic bug.

### task
The access token of your app is a signed JWT (ES256). Its payload is `{ "sub": "u1", "email": "asha@example.test", "diagnosis": "J45", "exp": … }`. A proxy company sees the token in a log file, two days after it expired. What can it do?

### choices
1. Nothing: without the private key the content can't be read.
2. Read the email address and the diagnosis, but not use the token to call the API.
3. Read it, set `exp` to next year, and call the API.
4. Nothing: an expired token can't be decoded any more.

### why
Reading needs no key, and `exp` is only a date in the payload: it stops an honest API, not a reader. Changing `exp` breaks the signature, so the API refuses the changed token.

The fix isn't encryption. It is not putting a diagnosis into a token, and not writing tokens into logs.

## step one-algorithm
title: Who chooses the algorithm?
kind: code
lang: javascript
check: script
minutes: 9

### concept
The header says how the token was signed: `{"alg":"RS256"}`. But the header is written by whoever **sends** the token. A verifier that asks the token how it wants to be checked can be fooled in two famous ways:

- **`alg: none`**: "I'm not signed, please accept me." Old libraries did.
- **Algorithm confusion**: RS256 signs with a *private* key and verifies with a *public* one. HS256 uses **one shared secret** for both. The attacker takes your public key, which is public, uses its text as the HS256 **secret**, signs whatever they like, and writes `HS256` in the header. A verifier with one `key` variable and an `if` on the header computes the same HMAC with the same text, and it matches.

The rule: **the verifier decides** which algorithm it accepts. A header with anything else is refused before any signature is computed.

| | HS256 | RS256, ES256, EdDSA |
|---|---|---|
| Keys | one shared secret | private signs, public verifies |
| Who can make tokens | everybody who can check them | only the issuer |
| Good for | one service that does both | several services, other companies |

### interview
The alg header comes from the attacker, so the verifier must fix the algorithm. Otherwise there is alg none, and the confusion attack, where someone signs with HS256 and uses my RSA public key as the secret. In code I always pass the list of allowed algorithms to the library, and keys are bound to one algorithm. I use asymmetric keys when other services verify tokens, because with HS256 everyone who can verify can also forge.

### task
`verifyToken(token, publicKeyPem)` was written by hand to support "all algorithms". Your service only ever signs with **RS256**. Make it safe:

- return the claims of a token that is really signed with RS256 by the holder of the private key;
- throw an `Error` for everything else: another `alg`, a changed payload, an empty signature, a text that is no token.

### hints
1. Read the function as an attacker: you control the whole token, and you know the public key. Which branch would you like to end up in?
2. There is one algorithm this service uses. Compare the header with it first. The other branches have no reason to exist.
3. Verify the signature before you hand out the payload, and make sure that a "false" from the verification becomes an error.

### why
You removed code to make it safer, and that is typical. In a real project you wouldn't write this function at all: `jose` and similar libraries take a list of allowed algorithms and also check the kind of key. The bug still appears when somebody leaves that list out.

## step check-the-claims
title: A good signature isn't enough
kind: code
lang: javascript
check: script
minutes: 8

### concept
Your identity provider signs tokens for **many** applications with the same key. So a valid signature only says "our provider made this". The claims say whether it is meant for **you, now, for this purpose**:

- **`iss`**: is it from the issuer I trust?
- **`aud`**: is it for my API? Without this check, a token that a user gave to a harmless quiz app opens your payment API.
- **`exp`**: is it still valid? Allow a few seconds, because clocks differ. And a token **without** `exp` would live for ever: demand the claim.
- **`typ`** in the header: an access token says `at+jwt` (RFC 9068). An **ID token** is signed by the same provider and is no key for an API.

```js
const { payload } = await jwtVerify(token, key, {
  issuer: 'https://id.example.com',
  audience: 'https://quiz.example.com',
  algorithms: ['ES256'],
});
```

`jose` checks `exp` and `nbf` by itself **when they are there**. The rest it checks only if you ask.

### interview
After the signature I check that the issuer is mine, the audience is this API, the token hasn't expired, with a few seconds of tolerance, and that it is an access token and not an ID token. The audience is the one people forget. Without it, a token issued for any other app of the same provider works on my API.

### task
`createVerifier({ key, issuer, audience })` returns `verify(token)`. It uses `jose` and accepts far too much. Make it accept only

- tokens signed with **ES256**, from `issuer`, for `audience`;
- that have an `exp` and a `sub`, and are not expired, with **30 seconds** of tolerance;
- whose header type is `at+jwt`.

It resolves with `{ userId, scopes }`: `sub`, and the text in `scope` split into a list (an empty list if there is none). It rejects for everything else.

### hints
1. The third argument of the verify function holds the conditions. Compare what is there with the list in the task.
2. The options have a name for each condition: the issuer, the audience, the algorithms, the type, the tolerance, and the claims that must be present.
3. A claim that is missing isn't checked at all, unless you say that it is required.

### why
Of the nine wrong tokens, seven had a perfect signature by the right key. That is why "we verify the JWT" is only half an answer in an interview.

## step logout-is-hard
title: Why logout is hard
kind: predict
minutes: 5
answer: 3

### concept
A server session ends when you delete its row. A JWT has no row: every API that has the public key accepts it until `exp`, without asking anybody. That is what makes it fast, and what makes it hard to take back.

What you can do:

| Approach | Price |
|---|---|
| **Short life** (5 to 15 minutes) and a refresh token that *can* be revoked | up to that long, the old token still works |
| **Denylist** of `jti` values until their `exp` | a lookup with every request |
| **Token version** on the user (`ver` in the token, compared with the user's row) | the same lookup, but it ends *all* tokens of the user |
| **Change the signing key** | signs everybody out: for emergencies |

If you look something up with every request anyway, a plain server session is simpler. For one web application with one backend, it is often the better choice.

### interview
A signed access token can't be taken back, because the APIs don't ask anyone. So I keep it short, five to fifteen minutes, and revoke the refresh token at logout. Where even that is too long, for example after a password change or when an admin loses rights, I add a check of a token version or a denylist for the sensitive routes, and accept the lookup. For a single web app I'd rather use a server session.

### task
Access tokens live 15 minutes, refresh tokens 30 days. Malware copied **both** tokens of Asha at 10:00, right after they were issued. Asha clicks "log out" at 10:05: the app forgets its tokens, and the server revokes the refresh token. Nothing else is in place. Until when can the thief act as Asha?

### choices
1. Until 10:05: logging out ends the tokens.
2. For 30 days, because the refresh token was copied.
3. Until 10:15, and then again after each refresh.
4. Until 10:15, and then no more.

### why
The refresh token is looked up on the server, so revoking it works at once. The access token isn't looked up anywhere: it opens the API until it expires. Those ten minutes are the price of not asking. Shorten the life of the token, or add a lookup where ten minutes are too much.
