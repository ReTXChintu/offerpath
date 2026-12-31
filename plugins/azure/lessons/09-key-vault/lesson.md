---
id: key-vault
title: "Key Vault and settings"
order: 9
minutes: 14
interviewWeight: 2
topics: [azure key vault, secret rotation, key vault references, app settings]
---

## step secret-reader
title: Read a secret, but not every time
kind: code
lang: javascript
check: script
minutes: 8

### concept
With managed identities most secrets disappear. Some stay: the password of a partner's API, a webhook key. They belong into **Key Vault**: encrypted, with a log of every read, versions, and access by role (`Key Vault Secrets User` reads values).

A read is a network call, and a vault allows only some thousand a second for everybody. Reading it for each request makes your API slow, and the vault answers 429 at the worst time. Reading it **once at the start** has another problem: after a **rotation**, your app goes on with the old password until somebody restarts it.

So keep the value for some minutes:

- **Fresh**: answer from memory.
- **Too old**: read again, and get the newest version, because you ask without a version.
- **Twenty requests at the same moment** with an empty cache: one call, and all wait for it.
- **The vault can't be reached** and you still have an old value: use that and try again next time. A password that is ten minutes old probably works; no password never does.

How is a rotation done without a gap? The other side must accept **two** passwords for a while: create the new one, store it as a new version, wait until every cache has it, then switch the old one off.

A deleted secret can be recovered for up to 90 days (**soft delete**). With **purge protection**, nobody can remove it for good before that.

### interview
I prefer managed identities, so that there is nothing to store. What is left goes to Key Vault, read by the app's identity with the Secrets User role. I cache values for some minutes with a single call in flight, so a rotation is picked up without a restart, and I serve the last known value when the vault is briefly unavailable. Rotation needs an overlap in which the old and the new secret both work.

### task
Write `createSecretReader(client, { ttlMs, now })`. `client` is a real `SecretClient` (its server is this lab's model). `now()` gives the current time in ms; use it instead of `Date.now()`, so that the checks can move the time.

It returns a function `read(name)` that resolves with the **value** of the secret:

- it asks the vault at most once per name within `ttlMs`, also when many callers come at the same moment;
- after `ttlMs` it reads again and finds a rotated secret;
- when that read fails and there is an old value, it resolves with the old one, and the next call tries again;
- when it fails and there is no old value, it rejects, and the next call tries again.

### hints
1. Keep a Map from the name to an entry with the value and the time of the read. The client's method answers with an object; the secret itself is one of its properties.
2. For callers at the same moment, keep the promise of the read that is on its way, too. Whoever finds one there waits for it instead of starting another.
3. The promise must go when it is done, in both cases. Otherwise one failure stays for ever.

## step settings
title: Settings that fail at the start
kind: code
lang: javascript
check: script
minutes: 6

### concept
App Service, Functions and Container Apps give settings to your code as **environment variables**. For a secret you don't put the value there but a **Key Vault reference**:

`PARTNER_KEY = @Microsoft.KeyVault(VaultName=kv-files;SecretName=partner-key)`

The platform reads the secret with the app's identity, and your code sees only the value. After a rotation the new value arrives within 24 hours, or at the next restart.

**The trap**: when the reference can't be resolved (no role, a typing error, a closed network), the app doesn't stop. The variable then holds the **text of the reference itself**. Your code sends `@Microsoft.KeyVault(…)` as a password to the partner, gets a 401, and you look for the fault at the partner.

So check settings once at the start, all of them, and refuse to run when something is wrong. A slot swap or a new revision then fails **before** users see it. And never print the values, only the names: logs have many readers.

### interview
Secrets reach my app as Key Vault references in the app settings, resolved by the platform with the managed identity. If a reference can't be resolved, the app gets the reference text instead of the secret, so I validate all settings at startup, detect that case, list every problem by name but never by value, and exit. The deployment then stops at the health check instead of failing in front of users.

### task
Write `loadSettings(env)`:

- required texts: `STORAGE_BLOB_URL` (must be an `https://` address) and `PARTNER_KEY`; optional: `PORT` (a whole number from 1 to 65535, 8080 when it is missing).
- A value that is empty, or is still an unresolved Key Vault reference, is a problem.
- Without problems, return `{ storageBlobUrl, partnerKey, port }`, with the port as a number.
- With problems, throw **one** error whose message names **every** setting that is wrong, and contains no values.

### hints
1. Collect the problems in a list while you go through the settings, and throw only at the end.
2. An unresolved reference always starts with the same characters. Upper and lower case may differ, so compare without case.
3. Number() is generous: it makes 0 out of an empty text and accepts 80.5. Test the text or the result for being whole and in range.
