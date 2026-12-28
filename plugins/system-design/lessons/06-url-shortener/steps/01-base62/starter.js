const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

function encode(n) {
  return n.toString(36);
}

function decode(code) {
  return parseInt(code, 36);
}
