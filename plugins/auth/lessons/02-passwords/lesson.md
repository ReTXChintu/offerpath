---
id: passwords
title: Passwords
order: 2
minutes: 31
interviewWeight: 3
topics: [password hashing, authentication, account enumeration, password reset]
---

## step hash-password
title: Store a password you can't read
kind: code
lang: javascript
check: script
minutes: 9

### concept
Assume that your user table will leak one day: a backup, an injection, a former employee. Then the question is what an attacker can do with it.

- **Plain text or encrypted**: everything is lost at once. If the server can decrypt, so can whoever took the key.
- **SHA-256**: one-way, but built to be *fast*. A single graphics card tries **billions** of guesses per second, and most passwords are in the first few billions.
- **A password hash**: argon2id, scrypt or bcrypt. Slow and (except bcrypt) memory-hungry **on purpose**, so an attacker gets thousands of guesses per second instead of billions. Your login takes a quarter of a second, and nobody minds.

The **salt** is a random value per user, stored next to the hash. Without it, two people with the same password have the same hash, and one precomputed table breaks everybody. With it, each account has to be attacked alone. A salt is not a secret.

The **cost** has to grow as computers get faster, so store it with the hash:

```text
scrypt$16384$8$5$Zm9vYmFy…$q83vEjRW…
       N     r p salt      hash
```

OWASP's first choice is **argon2id**. Node 22 has no argon2 built in (Node 24 does), so this lesson uses `scrypt` from `node:crypto`, with a cost OWASP accepts. Use the **asynchronous** `scrypt`: `scryptSync` stops your whole server for every login.

### interview
I store passwords with a slow, salted password hash: argon2id if I can choose, else scrypt or bcrypt with a sensible cost. SHA-256 is wrong here because it is fast, and an attacker with the table can try billions of guesses per second. The salt makes every account a separate attack. I keep the parameters in the stored string, so I can raise the cost later and rehash at the next login.

### task
Write both functions with `node:crypto`:

- `hashPassword(password)` resolves with `scrypt$N$r$p$salt$hash`: N = 16384, r = 8, p = 5, a random salt of 16 bytes and a hash of 32 bytes, both as `base64url`;
- `verifyPassword(password, stored)` resolves with `true` or `false`. It takes the cost and the salt **from the stored text**, so older hashes with another cost still work;
- an account without a password (`stored` is `null`, because the person signs in with a provider) is `false`, not an error;
- neither function may block the server while it works.

### hints
1. The starter's hash is fast, has no salt, and says nothing about how it was made. Everything you need for the check must be in the stored text.
2. Split the stored text at the dollar signs, turn the three numbers back into numbers and the salt back into bytes. Then derive a key from the given password with those values, as long as the stored hash, and compare the two.
3. `promisify` from `node:util` gives you a scrypt you can await. Compare the two buffers with `timingSafeEqual`.

### why
The check derived the hash again from your stored text alone, so the format really carries everything. `timingSafeEqual` takes the same time wherever the first difference is. For a password hash an attacker could hardly use that difference, but for tokens and signatures it matters, so make it a habit for every secret you compare.

## step quiet-login
title: A login that doesn't gossip
kind: code
lang: javascript
check: script
minutes: 7

### concept
"No account with this email." That is friendly, and it tells an attacker which of a million leaked addresses have an account here. On a dating site or a clinic's portal, that alone is private.

An answer gives accounts away in three ways:

1. **The words** or the status differ.
2. **The time** differs. If the account doesn't exist, you skip the slow hash and answer in 2 ms instead of 250. That is easy to measure over the internet.
3. **Other doors** differ: "this address is already taken" at sign-up, "we have sent you a mail" at the password reset. Let both answer "check your inbox", and put the difference in the mail.

For the time: do **the same work** for an unknown account. Hash the password against a dummy hash and throw the result away.

### interview
A login should give the same answer, with the same status and after the same work, whether the account exists or not. The part people miss is the timing: if I skip the password hash for unknown users, the answer is a hundred times faster. So I verify against a dummy hash. Sign-up and password reset need the same care, because they leak the same thing.

### task
Fix `createLogin({ users, passwords })`. It returns `login(email, password)`.

- `users.findByEmail(email)` gives `{ id, email, passwordHash }` or `null`. Addresses are stored in lower case; people type `Asha@Example.test` and a space at the end.
- `passwords.hash(password)` and `passwords.verify(password, hash)` are slow. `verify` gives `false` at once for something that isn't a hash.
- Success: `{ ok: true, user: { id, email } }`, and nothing else about the user.
- Any failure: `{ ok: false, error: 'Wrong email or password.' }`, after the **same slow work** for an unknown address as for a wrong password.

### hints
1. Look for every place where the function returns early. What does an attacker with a stopwatch learn there?
2. For an unknown address you still need a real hash to verify against. Make one, once, from a password nobody knows, and keep it for later calls.
3. The result of verifying against the dummy must never count: success needs a user *and* a right password.

### why
Both failures now cost one slow hash. The dummy is made once and awaited by everybody, so only the first login after a start pays for it. Signing in with the dummy's own password would find no user, so it stays a failure.

## step reset-link
title: The password reset link
kind: code
lang: javascript
check: script
minutes: 9

### concept
A reset link **is** a password for a short time. Whoever has it owns the account. So treat it like one:

- **Unguessable**: at least 128 random bits from `node:crypto`. Never `Math.random()`, whose next values can be computed from the earlier ones.
- **Not readable in the database**: store a hash of the token. A leaked table must not be a list of open doors. Here a fast SHA-256 is **fine**: the token is 256 random bits, so there is nothing to guess. Slow hashes are for weak secrets that people choose.
- **Short**: 15 to 60 minutes.
- **Once**: using it removes it, and so does asking for a new one.
- **Quiet**: the same answer for unknown addresses.

And after the reset, **end all sessions**. The usual reason for a reset is "somebody is in my account", and that somebody is still signed in.

### interview
A reset token is a temporary password: random from a crypto generator, sent by mail, stored only as a hash, valid for about half an hour and for one use. The request gives the same answer for unknown addresses. After the reset I end the user's sessions and refresh tokens, because otherwise the attacker who caused the reset stays signed in.

### task
Write `createResets({ users, resets, sessions, mail })` with two functions:

- `request(email)`: for a known user, mail a link `https://shop.test/reset?token=<token>` with `mail.send(email, text)`. It resolves with `{ message: 'If the address is known, a link is on its way.' }` for everybody;
- `reset(token, newPassword)`: resolves with `true` and sets the password, or with `false` for a wrong, used or old token. A link lives **30 minutes**.

You have: `users.findByEmail(email)`, `users.setPassword(userId, password)` (it hashes), `sessions.endAll(userId)`, and a table: `resets.put({ key, userId, expiresAt })`, `resets.take(key)` (removes the row and returns it, or `null`, in one step) and `resets.removeFor(userId)`.

### hints
1. The user gets the token and the table gets something else. When the token comes back, how do you find the row again?
2. The same input always gives the same SHA-256. So the row's key can be the hash of the token, and you compute it again when the token returns.
3. Taking the row out is what makes the link work only once. Check the time after that. A new request first removes the user's older rows.
4. After the password is set, one more line ends the visits that were already open.

### why
`take` finds and removes in one step. With "find, then delete", two requests at the same moment would both find the row. Real databases give you the same with `DELETE … RETURNING`.
