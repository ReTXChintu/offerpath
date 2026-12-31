import { randomBytes } from 'node:crypto';

const nonce = randomBytes(16).toString('base64');

export function securityHeaders() {
  return (req, res, next) => {
    res.locals.nonce = nonce;
    res.set('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline' https:");
    next();
  };
}
