---
id: abuse
title: Guessing, second factors and passkeys
order: 12
minutes: 23
interviewWeight: 2
topics: [rate limiting, account lockout, credential stuffing, totp, mfa, passkeys, webauthn]
---

## step login-guard
title: Slow down the guesser, not the user
kind: code
lang: javascript
check: script
minutes: 9

### concept
Three attacks on a login form look alike and need different counters:

| Attack | Looks like |
|---|---|
| **Brute force**: many passwords for one account | many failures, same account |
| **Credential stuffing**: leaked pairs of address and password | few failures per account, many accounts |
| **Password spraying**: `Summer2026!` for everybody | one failure per account, all accounts |

"Lock the account after 5 failures" stops only the first one, and it is a gift to somebody who wants to annoy you: five wrong tries, and **you** can't get in.

A good start is two counters:

- failures per **account and address together**: the guesser is stopped, and the owner on another address isn't;
- failures per **address**, over all accounts: this catches spraying and stuffing from one place.

Attackers with thousands of addresses get past both. That is what a limit per account with a growing delay is for, a CAPTCHA after some failures, a check against lists of leaked passwords, and above all a **second factor**.

And count **before** you check the password. If you check first and count after, a hundred parallel requests all see "0 failures".

### interview
I limit failed logins per account plus IP, and per IP over all accounts, because credential stuffing spreads over many accounts. I avoid a hard account lockout, since anyone could lock out a user on purpose. The attempt is counted before the password check, atomically in Redis, so that parallel requests can't slip through. The answer is a 429 with Retry-After. Against distributed attacks I add a second factor and a check for leaked passwords.

### task
Write `createLoginGuard({ verify, pairLimit, addressLimit, windowMs })`. It returns `login({ email, password, ip })`. `await verify(email, password)` gives `true` or `false`.

- The result is `{ ok: true }`, `{ ok: false, status: 401 }`, or `{ ok: false, status: 429, retryAfter }`, with the whole seconds until the next try, rounded up;
- after `pairLimit` failures for the same address **and** account, or `addressLimit` failures of one address, the answer is 429 **without calling `verify`**, also for the right password;
- a counter ends `windowMs` after its first failure;
- a success is no failure: it clears the counter of the pair and doesn't count for the address;
- parallel tries can't get past the limits. `Asha@Example.test` and `asha@example.test` are the same account.

(One server, so a `Map` is fine here. With several, the counters belong in Redis.)

### hints
1. Two counters with different keys can share the same code: how many, and since when.
2. Between "is there room?" and "count one" there must be no await. Then no other request can come in between.
3. Count the attempt as a failure at first. When the password turns out to be right, take that back.

### why
Fifty parallel guesses, and `verify` ran only as often as the limit allows. Notice what the owner of the account felt: nothing. She signed in from another address in the middle of the attack.

## step totp
title: The six digits in the app
kind: code
lang: javascript
check: script
minutes: 9

### concept
Authenticator apps show a new code every 30 seconds, also in flight mode. No magic: the app and the server share a **secret** (that was the QR code) and a clock. This is **TOTP**, RFC 6238:

1. `step = floor(seconds since 1970 / 30)`
2. `mac = HMAC-SHA1(secret, step as 8 bytes, big-endian)`
3. The low 4 bits of the last byte are an **offset**. Take 4 bytes from there, and clear the top bit.
4. The number modulo 1,000,000, written with 6 digits. `7081` is shown as `007081`.

(SHA-1 is broken for signatures, but fine inside an HMAC. All apps use it.)

On the server three things matter as much as the formula:

- **Clocks differ**: accept the step before and after, not more.
- **Once**: a code that was used is dead, though its 30 seconds aren't over. Somebody may have looked over your shoulder. Remember the last step you accepted.
- **Limit the tries**: with a million possibilities and three valid codes at any time, an unlimited guesser gets in within hours or days.

The server must be able to read the secret, so it can't be hashed. Encrypt it. And give people **recovery codes**: they do lose phones.

A code can still be **phished**: the false page asks for it and uses it at once. Only passkeys and security keys stop that.

### interview
TOTP is an HMAC of the current 30-second step with a shared secret, cut to six digits. I accept one step before and after for clock drift, never accept the same step twice, and limit the attempts. The secret is stored encrypted, because the server needs it to compute the code. It is much better than SMS, which can be redirected by swapping the SIM, but it can still be phished. Passkeys can't.

### task
`base32Decode` is given (the secret in the QR code is base32). Write

- `codeAt(secret, ms)`: the code for a moment in milliseconds, as a text of 6 digits;
- `createSecondFactor(secret)`: returns `check(code)`, which gives `true` for the code of the current step, the one before or the one after. After a code was accepted, it and all codes of **earlier** steps are refused.

### hints
1. The starter has two of the four steps wrong. Compare each line with the list above.
2. A Buffer has methods to write a 64-bit number and to read a 32-bit number in big-endian order. The 64-bit one wants a BigInt.
3. The same three steps are tried in each check. What has to be true of a step, besides the matching code, after one was accepted before?

### why
Your function gave the same codes as the test values in RFC 6238, so it would agree with every authenticator app. Libraries do the formula for you. The replay check and the limit are what they often leave to you.

## step passkeys
title: Why a passkey can't be phished
kind: predict
minutes: 5
answer: 2

### concept
Everything so far is a **shared secret**: the user knows it, types it, and can type it into the wrong page. A **passkey** (the standard is **WebAuthn**) is a key pair:

- At registration, the device makes a pair for **this site** and gives the server the **public** key. The private one stays in the device, or in the user's encrypted cloud keychain.
- At login the server sends a random **challenge**. The device asks for a finger, a face or a PIN, and signs the challenge **together with the origin** that the browser reports.
- The server checks the signature with the stored public key, that the challenge is the one it sent and unused, and that the origin and the site's id are its own.

What follows from that:

- A leaked user table holds only public keys. Nothing to crack.
- The **browser** decides which key fits, by the real domain. The user can't be talked into using it elsewhere.
- One gesture is two factors: the device you have, and the finger or PIN.

The hard part is the rest: what happens when somebody loses all devices? If the way back is "a link by mail", your login is as strong as that mailbox.

### interview
A passkey is a public key credential bound to the domain. The server sends a challenge, the authenticator signs it together with the origin, and the server verifies it with the public key it stored. It is resistant to phishing because the browser only offers the key on the right domain, and there is no secret on the server to steal. I'd use a maintained WebAuthn library, and think hard about account recovery, because that becomes the weakest point.

### task
A user gets a perfect copy of your login page on `https://sh0p.test`. Behind it, the attacker passes everything on to your real site at once. Your users sign in with one of three ways: **(a)** password and TOTP, **(b)** password and SMS code, **(c)** a passkey. Where does the attacker get in?

### choices
1. Nowhere: a second factor always stops phishing.
2. With (b) only, because SMS isn't encrypted.
3. With (a) and (b), not with (c).
4. With all three, because the attacker passes on the challenge as well.

### why
Codes can be typed into the wrong page, and the attacker uses them within seconds. With the passkey, the browser looks for a key for `sh0p.test` and finds none. Even if it signed something, the origin inside would be the wrong one, and your server would refuse it.
