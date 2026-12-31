import { createHmac } from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Decode(text) {
  const bits = [...text.toUpperCase().replace(/[\s=]/g, '')]
    .map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, '0'))
    .join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

const STEP_MS = 30_000;

function codeOfStep(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = mac.at(-1) & 0x0f;
  const number = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(number % 1_000_000).padStart(6, '0');
}

export function codeAt(secret, ms) {
  return codeOfStep(secret, Math.floor(ms / STEP_MS));
}

export function createSecondFactor(secret) {
  let lastStep = -1; // in a real app: a column of the user

  return function check(code) {
    const now = Math.floor(Date.now() / STEP_MS);
    const step = [now - 1, now, now + 1].find((s) => s > lastStep && codeOfStep(secret, s) === code);
    if (step === undefined) return false;
    lastStep = step;
    return true;
  };
}
