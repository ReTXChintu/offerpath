const HEADER = 5;
const TRAILERS = 0x80;
const UNAVAILABLE = 14;

const failure = (message, code) => Object.assign(new Error(message), { code });

function parseTrailers(bytes) {
  const lines = bytes.toString().split('\r\n').filter(Boolean);
  return Object.fromEntries(
    lines.map((line) => {
      const colon = line.indexOf(':');
      return [line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim()];
    }),
  );
}

export async function* readGrpcWeb(body) {
  let rest = Buffer.alloc(0);
  for await (const chunk of body) {
    rest = Buffer.concat([rest, chunk]);
    while (rest.length >= HEADER) {
      const end = HEADER + rest.readUInt32BE(1);
      if (rest.length < end) break;
      const isTrailers = (rest[0] & TRAILERS) !== 0;
      const content = rest.subarray(HEADER, end);
      rest = rest.subarray(end);
      if (!isTrailers) {
        yield content;
        continue;
      }
      const trailers = parseTrailers(content);
      const code = Number(trailers['grpc-status']);
      if (code === 0) return;
      throw failure(decodeURIComponent(trailers['grpc-message'] ?? ''), code);
    }
  }
  throw failure('The answer broke off.', UNAVAILABLE);
}
