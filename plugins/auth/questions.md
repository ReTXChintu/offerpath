# Authentication and web security interview questions

Short model answers. Say them in your own words, and link them to something you have built: here, or at work. If you have only practised something in this lab, say so. The scenario questions have no single right answer: the interviewer wants to hear what you do first, how you find the cause, and what you change so that it doesn't happen again.

## Passwords and sessions

### 1. What is the difference between authentication and authorization?
Authentication is who you are: a password, a session, a token. Authorization is what you may do, and to which object. I check them in that order: 401 when I don't know the caller, 403 when I know them and they lack the right, and 404 for an object whose existence should stay private.

### 2. How do you store passwords, and why not with SHA-256?
With a slow, salted password hash: argon2id if I can choose, else scrypt or bcrypt. SHA-256 is built to be fast, so whoever has the table can try billions of guesses per second. The salt is random per user, so equal passwords have different hashes and every account is a separate attack. I store the cost with the hash, so I can raise it later and rehash at the next login.

### 3. How can a login form tell an attacker which accounts exist?
By different messages, by a different status, and by time: without an account the server skips the slow hash and answers much faster. I give one message and verify against a dummy hash for unknown users. Sign-up and password reset must be just as quiet: they say "check your inbox", and the mail makes the difference.

### 4. What do HttpOnly, Secure and SameSite do on a cookie?
HttpOnly hides the cookie from scripts, so an XSS can't carry it away. Secure sends it over HTTPS only. SameSite controls requests that other sites cause: Strict never sends it, Lax only when the user navigates there, None always, and then it needs Secure. With the __Host- prefix the browser also makes sure that no subdomain has set it.

### 5. What is session fixation?
The attacker gives the victim a session id that they already know, for example with a planted cookie, and waits for the login. If the id stays the same, the attacker is signed in too. So the server issues a new id at login and at every change of rights, and never accepts an id it didn't create.

### 6. Scenario: a user says "somebody is in my account". What do you do, and what must the system be able to do?
First I stop the damage: end all sessions, revoke all refresh tokens, and start a password reset to a verified address, after checking that the attacker didn't change that address. Then I look at the log: logins, devices, changes to email, second factor and API keys, and undo what the attacker did. The system needs a list of sessions that can be revoked, an audit log, and mails to the user about such changes. If more accounts are affected, it may be credential stuffing, and then I look at the login as a whole.

## Tokens

### 7. What is in a JWT, and who can read it?
A header, a payload with claims, and a signature, each in base64url. Everybody who has the token can read the first two, because it is signed and not encrypted. So no personal data goes in. The signature proves who made it and that nobody changed it.

### 8. How do you validate a JWT correctly?
With a library, and with a fixed list of allowed algorithms. I check the signature with the issuer's key, then the issuer, the audience, the expiry with a few seconds of tolerance, and that it is an access token and not an ID token. Claims I rely on must be required, because a missing exp isn't checked by itself. The audience is what people forget: without it, a token for another app works on my API.

### 9. What is algorithm confusion?
The attacker changes the header from RS256 to HS256 and signs the token with my RSA public key as the shared secret. If my code picks the algorithm from the header, it computes the same HMAC with the same public text and accepts the token. The fix is that the verifier decides which algorithm it accepts, never the token.

### 10. JWT or server session: how do you choose?
For one web application with one backend I prefer a session in a cookie: it is simple and I can end it at once. Signed tokens pay off when several services or other companies must check them without asking me. The price is that I can't take them back before they expire, so they must be short and need a refresh token that I can revoke.

### 11. Explain refresh token rotation and reuse detection.
Each use of a refresh token gives a new one and kills the old one. All tokens from one login form a family. If a used token comes back, either the user or a thief has an old copy, and I can't tell which, so I revoke the whole family and that device signs in again. Marking a token as used must be one atomic step, or two parallel requests both win.

### 12. Where should a single-page app keep its tokens?
Best is not to have any: a small backend keeps the tokens, and the browser has an HttpOnly session cookie. Otherwise the access token stays in memory and the refresh token in an HttpOnly, Secure, SameSite cookie. I avoid localStorage because any script on the page can read it and send it away. No place stops XSS itself: a script can still act as the user while the page is open.

### 13. Scenario: after you turned on refresh token rotation, some users are signed out at random. Why?
Probably parallel refreshes. Two tabs, or five requests that got a 401 together, use the same refresh token. The first wins, the others look like a theft, and the family is revoked. It can also be a lost response: the server rotated, the client never got the new token and tries the old one. I'd confirm it in the log: reuse within a second, from the same device. Then I make the client refresh once at a time, shared between tabs, and allow a grace period of a few seconds on the server, which I'd weigh against the small window it gives a thief.

### 14. Scenario: a signing key has leaked. What now?
Everybody with that key can make valid tokens for anybody, so I don't wait for the usual overlap. I create a new key, sign with it, and remove the old public key from the JWKS at once. I also have to know how long the verifiers cache the set, or restart them. All users sign in again. Then I look for tokens I never issued, find out how it leaked, and move the key to a KMS so that it can't be copied.

## OAuth and single sign-on

### 15. Walk me through the authorization code flow with PKCE.
The app makes a random verifier and a state, keeps both, and sends the browser to the provider with the state and the SHA-256 hash of the verifier, the challenge. The user signs in and agrees. The provider sends the browser back with a code and the state. The app compares the state and exchanges the code, together with the verifier, for tokens in a server-to-server request. A stolen code is worthless without the verifier.

### 16. What do state and nonce protect?
State ties the callback to the browser that started the flow, so nobody can make me finish the attacker's login. The nonce ties the ID token to this login: I send it at the start, the provider writes it into the token, and an ID token recorded earlier doesn't match. State is about the redirect, nonce about the token.

### 17. ID token or access token: what is the difference?
The ID token is for the client and says who signed in. Its audience is my client id, and I check it once, at the login. The access token is for the API, and the client only passes it on without reading it. I never send ID tokens to an API, and I don't take an access token as a proof of login, because it may have been issued to another app.

### 18. Scenario: a customer wants SAML single sign-on, and you have only done OpenID Connect. How do you go about it?
I say so, and then what carries over: the user is sent to their identity provider and comes back with a signed statement, and I check signature, issuer, audience, time, and that it answers my request. In SAML that is an XML assertion, posted to my ACS address. I wouldn't write the XML part, because of signature wrapping. I'd use a maintained library, or put a broker such as Keycloak in between, so that my app still speaks OIDC. I'd also ask how users are deactivated, because sign-on alone doesn't end my sessions: SCIM, or short sessions.

## Access control and web attacks

### 19. What is broken object level authorization, and how do you prevent it?
The API checks that I'm signed in but not whose object I ask for, so I change the id in the URL and see somebody else's invoice. I put the owner or the tenant into the query itself, so a foreign object isn't found, and answer 404. Random ids are no protection. And each route with an id gets a test with another user's id.

### 20. RBAC or ABAC?
Roles are simple and easy to audit, and I start with them. When the rules need the object or the situation, such as "editors may edit drafts of their own company", I add attributes. More important than the name is one place that decides, for example can(user, action, resource), with deny as the default and the tenant check first.

### 21. Doesn't CORS protect my API from other websites?
No. CORS only tells a browser which other origins may read a response. Simple requests are sent anyway, with their side effects, and curl ignores it completely. Against forged requests I use SameSite cookies and a check of the Origin header or a CSRF token, and against everybody else, authentication. The dangerous mistake is to reflect any origin together with credentials.

### 22. How do you prevent XSS?
By encoding output for the place it goes to. React does that for text and attributes. What stays is javascript: links, dangerouslySetInnerHTML, and JSON inside a script tag, so there I check the scheme, sanitize with a library, and escape the less-than sign. A Content Security Policy with a nonce is the second line, for the day when somebody forgets.

### 23. Scenario: your app shows previews for links that users paste. A security tester gets your cloud credentials through it. What happened, and how do you fix it?
That is SSRF: my server fetched the metadata address 169.254.169.254, directly or through a redirect or a domain that points there. First I turn the feature off and replace the credentials. Then: allow only http and https, resolve the name, refuse private, loopback and link-local addresses for IPv4 and IPv6, connect to exactly the address I checked, and check each redirect again. The fetcher also goes into a network that can't reach anything internal, and I turn on the protected version of the metadata service.

### 24. Scenario: thousands of failed logins per minute, from many addresses, for many accounts. What is it, and what do you do?
Credential stuffing: somebody tries leaked pairs of email and password. A lock per account doesn't help, because each account sees one or two tries, and it would lock out real users. Now: limits per address and network, a CAPTCHA or a delay for risky logins, and a look at which logins *succeeded*. Those accounts lose their sessions and get a forced reset. Later: a check against known leaked passwords, a second factor or passkeys, and an alert on the ratio of failed logins.

### 25. Scenario: you get twenty minutes to review a pull request that adds a file download by id. What do you look for?
Who may call it, and is the owner in the query? Can the id or the name become a path, such as ../../.env? Which content type and file name go out, could an uploaded HTML file run as our page, so is there nosniff and Content-Disposition: attachment? Is there a size limit, and are downloads logged? Then I read the error path, because it often tells too much. I write down the worst finding first, with an example of the attack and a proposed fix, and ask for a test with another user's id.
