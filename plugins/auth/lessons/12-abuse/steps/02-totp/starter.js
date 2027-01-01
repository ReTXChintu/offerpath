import { createHmac } from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Decode(text) {
  const bits = [...text.toUpperCase().replace(/[\s=]/g, '')]
    .map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, '0'))
    .join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

export function codeAt(secret, ms) {
  const step = Math.floor(ms / 1000 / 60);
  const mac = createHmac('sha1', base32Decode(secret)).update(String(step)).digest();
  const offset = mac.at(-1) & 0x0f;
  const number = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(number % 1_000_000);
}

export function createSecondFactor(secret) {
  return function check(code) {
    return code === codeAt(secret, Date.now());
  };
}
