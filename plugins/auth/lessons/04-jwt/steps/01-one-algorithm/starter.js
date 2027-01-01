import { createHmac, createVerify } from 'node:crypto';

const decode = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

export function verifyToken(token, publicKeyPem) {
  const [header, payload, signature] = token.split('.');
  const { alg } = decode(header);

  if (alg === 'none') return decode(payload);

  if (alg === 'HS256') {
    const expected = createHmac('sha256', publicKeyPem).update(`${header}.${payload}`).digest('base64url');
    if (signature !== expected) throw new Error('Bad signature');
  }

  if (alg === 'RS256') {
    const verifier = createVerify('RSA-SHA256').update(`${header}.${payload}`);
    if (!verifier.verify(publicKeyPem, signature, 'base64url')) throw new Error('Bad signature');
  }

  return decode(payload);
}
