A payment provider calls your webhook. It signs each call with a secret you both know, like Stripe and GitHub do. Write `verifyWebhook({ body, headers }, secret)`:

- `body` is the **raw text** of the request, exactly as it arrived;
- `headers['x-timestamp']` holds the time of sending in seconds, `headers['x-signature']` the hex HMAC-SHA256 of `<timestamp>.<body>` made with the secret;
- return the parsed JSON of a call with the right signature;
- throw an `Error` for a wrong or missing signature, and for a call that is more than **5 minutes** old, so that nobody can record a call and send it again tomorrow.

Compare the signatures in constant time, and mind that a wrong one may have another length.
