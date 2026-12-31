An old application stored plain SHA-256 hashes. You can't turn them into scrypt hashes, because nobody knows the passwords. But at the moment somebody signs in, you do.

Write `checkAndUpgrade(user, password, { current, legacy, save })`:

- `user.passwordHash` starts with `scrypt$` when it is a new one; everything else is an old one;
- `await current.verify(password, hash)` checks a new hash, `await legacy.verify(password, hash)` an old one;
- resolve with `true` or `false`;
- after a **right** password with an old hash, store a new one: `await save(user.id, await current.hash(password))`. Never touch the table after a wrong password, and leave new hashes alone;
- if saving fails, the person is still signed in. The next login will try again.
