import { createVerify } from 'node:crypto';

const decode = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

export function verifyToken(token, publicKeyPem) {
  const parts = String(token).split('.');
  if (parts.length !== 3) throw new Error('Not a signed token');
  const [header, payload, signature] = parts;

  if (decode(header).alg !== 'RS256') throw new Error('Unexpected algorithm');

  const verifier = createVerify('RSA-SHA256').update(`${header}.${payload}`);
  if (!verifier.verify(publicKeyPem, signature, 'base64url')) throw new Error('Bad signature');

  return decode(payload);
}
