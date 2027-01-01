`LoginLimiter.allow(user)` lets each user try to log in at most `max` times. Many request threads call it, and an attacker sends 50 tries at the same moment. Make it correct:

- of all the calls for one user exactly `max` return `true`;
- `used(user)` returns how many were allowed, 0 for somebody unknown;
- users don't disturb each other's count.

`pause.run()` stands for the slow part between looking and counting. It must still be called for each allowed try.
