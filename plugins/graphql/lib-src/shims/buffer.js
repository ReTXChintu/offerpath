// The part of Node's Buffer the playground uses: base64 cursors.
const utf8 = (s) => unescape(encodeURIComponent(s));
const fromUtf8 = (s) => {
  try {
    return decodeURIComponent(escape(s));
  } catch {
    return s;
  }
};

class BufferShim {
  constructor(binary) {
    this.binary = binary;
  }
  static from(value, encoding) {
    const s = String(value);
    if (encoding === 'base64') return new BufferShim(atob(s));
    return new BufferShim(utf8(s));
  }
  toString(encoding) {
    if (encoding === 'base64') return btoa(this.binary);
    return fromUtf8(this.binary);
  }
}

if (typeof globalThis.Buffer === 'undefined') globalThis.Buffer = BufferShim;
