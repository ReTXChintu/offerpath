---
id: keys
title: Keys that change
order: 5
minutes: 17
interviewWeight: 2
topics: [key rotation, jwks, jwt, openid connect]
---

## step rotate-keys
title: Rotate a key without signing anybody out
kind: code
lang: javascript
check: script
minutes: 9

### concept
A signing key that never changes is a secret that waits to leak. So you **rotate**: make a new key every few months, and at once when the old one may be known.

If you simply swap it, every token signed a minute ago becomes invalid. The solution is a small overlap, and two names:

- every key has an id, the **`kid`**. The token's header carries it;
- the issuer publishes its **public** keys at one address, the **JWKS** (JSON Web Key Set). A verifier looks up the `kid`.

```json
{ "keys": [
  { "kid": "2026-04", "kty": "EC", "crv": "P-256", "x": "…", "y": "…" },
  { "kid": "2026-01", "kty": "EC", "crv": "P-256", "x": "…", "y": "…" }
] }
```

Signing always uses the newest key. An old one stays **published** until the last token it signed has expired, and then disappears. After a leak you don't wait: you remove it at once, and people have to sign in again.

A private key as a JWK has one more field, `d`. If that one gets published, everybody can sign.

(With many verifiers that cache the set, publish the new key some minutes *before* you sign with it.)

### interview
Each key has a kid, tokens name the kid in the header, and the public keys are published as a JWKS. To rotate, I add the new key, sign with it, and keep the old public key until its last token has expired. Then nobody notices. If a key leaks, I remove it at once and accept that people must sign in again. The JWKS holds public keys only: a field called d would be the private one.

### task
Finish `createSigner({ generateKey, tokenSeconds })`. `await generateKey()` gives `{ kid, privateKey, publicKey }` for ES256. The signer has:

- `rotate()`: takes a new key; from now on it signs;
- `sign(claims)`: a token (ES256) with the `kid` in its header, `iat`, and an `exp` that is `tokenSeconds` from now;
- `jwks()`: resolves with `{ keys: […] }`, each a **public** key with its `kid` and `alg`. An old key stays in the list until the tokens it signed have expired, and is then gone.

The first `sign` may come before any `rotate`.

### hints
1. One variable for "the key" can't hold an old key and a new one. What do you have to remember about a key that no longer signs?
2. When a key is replaced, the last token it signed lives for `tokenSeconds` more. Note that moment with the key, and leave it out of the set afterwards.
3. `exportJWK` writes whatever key you give it. Look at which one the starter gives.

### why
A token signed a second before the rotation was still valid after it, and the old key left the set on its own. That is a rotation nobody notices, so you can do it often, and then it also works on the bad day.

## step follow-the-jwks
title: Follow somebody else's keys
kind: code
lang: javascript
check: script
minutes: 8

### concept
Now the other side: your API trusts tokens of a provider, and its keys change without a warning. You need its JWKS, but

- **not on every request**: a network call per request is slow, and when the provider is down, so are you;
- **not only at the start**: after a rotation you would refuse every new token until somebody restarts you.

So: cache the set, and when a token names a `kid` you don't have, **fetch again**. But the `kid` comes from the client. If each unknown one causes a fetch, anybody can make you hammer the provider. So there must be a **cool-down** between fetches.

`createRemoteJWKSet` from `jose` does all three. It returns a function to give to `jwtVerify` in the place of the key:

```js
const partnerKeys = createRemoteJWKSet(new URL('https://partner.example.com/keys'));
```

It remembers its set **inside** that function, so make it once.

Two header fields are traps: `jku` ("find my key at this address") and `jwk` ("here is my key"). They come from the sender. Your configuration says where the keys are, never the token.

### interview
I fetch the provider's JWKS once and cache it. When a token has a kid I don't know, I fetch it again, but with a cool-down, because otherwise anyone could trigger a fetch per request with random kids. That way rotation works without a restart. I never follow a jku or jwk header, because then the token would choose the key that verifies it.

### task
Fix `createVerifier({ jwksUrl, issuer, audience })`. Its `verify(token)` resolves with the claims, or rejects. Today it fetches the keys for every token and always takes the first one.

- Five tokens in a row cost **one** fetch.
- After the provider rotates, tokens of the new key work within a minute, without a restart, and those of the old key still do.
- Many tokens with made-up `kid` values cause at most a couple of fetches.
- The key only ever comes from `jwksUrl`.

Keep checking issuer, audience and algorithm (ES256).

### hints
1. How long does the starter remember what it fetched? Where would the memory have to live to survive one call?
2. The library has a function for exactly this. What matters is where you call it: once per verifier, or once per token.
3. Take the key with the token's `kid`, not the first one. The library does that if you hand it the whole set.

### why
The default cool-down of `jose` is 30 seconds and its cache lives for 10 minutes, so a key that the provider withdraws is gone from your API after 10 minutes at the latest. Know that number: it is your reaction time when a provider's key leaks.
