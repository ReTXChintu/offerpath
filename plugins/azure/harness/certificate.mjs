// A certificate for https://127.0.0.1, made fresh for every check and trusted
// only by that check's process. The Azure SDK sends a token over HTTPS only, as
// it should, so the lab's front door (cloud.mjs) needs one, and a key that sits in
// a repository would be a bad example. Node can sign but has no X.509 writer:
// this writes the few fields by hand.
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';

const len = (n) => {
  if (n < 0x80) return Buffer.from([n]);
  const bytes = n < 0x100 ? [n] : [n >> 8, n & 0xff];
  return Buffer.from([0x80 | bytes.length, ...bytes]);
};
const der = (tag, ...parts) => {
  const body = Buffer.concat(parts.map((p) => Buffer.from(p)));
  return Buffer.concat([Buffer.from([tag]), len(body.length), body]);
};
const seq = (...parts) => der(0x30, ...parts);
const oid = (hex) => der(0x06, Buffer.from(hex, 'hex'));
const time = (date) => der(0x17, Buffer.from(date.toISOString().replace(/^\d\d|[-:T]|\.\d+/g, ''), 'latin1'));

const ECDSA_SHA256 = seq(oid('2a8648ce3d040302'));
const COMMON_NAME = '550403';
const SUBJECT_ALT_NAME = '551d11';
const BASIC_CONSTRAINTS = '551d13';

/** `{ key, cert }` in PEM, for 127.0.0.1 and localhost, valid for a day around now. */
export function selfSigned(now = Date.now()) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const name = seq(der(0x31, seq(oid(COMMON_NAME), der(0x0c, Buffer.from('Offerpath Azure lab')))));
  const day = 86_400_000;
  const serial = randomBytes(8);
  serial[0] = (serial[0] & 0x7f) | 1;
  const altNames = seq(der(0x87, [127, 0, 0, 1]), der(0x82, Buffer.from('localhost')));
  const extensions = seq(
    seq(oid(SUBJECT_ALT_NAME), der(0x04, altNames)),
    seq(oid(BASIC_CONSTRAINTS), der(0x01, [0xff]), der(0x04, seq(der(0x01, [0xff])))),
  );
  const body = seq(
    der(0xa0, der(0x02, [2])),
    der(0x02, serial),
    ECDSA_SHA256,
    name,
    seq(time(new Date(now - day)), time(new Date(now + day))),
    name,
    publicKey.export({ type: 'spki', format: 'der' }),
    der(0xa3, extensions),
  );
  const cert = seq(body, ECDSA_SHA256, der(0x03, [0], sign('sha256', body, privateKey)));
  return {
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    cert: `-----BEGIN CERTIFICATE-----\n${cert.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`,
  };
}
