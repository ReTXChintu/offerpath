async function* frames(body) {
  let bytes = new Uint8Array();
  for await (const chunk of body) {
    const joined = new Uint8Array(bytes.length + chunk.length);
    joined.set(bytes);
    joined.set(chunk, bytes.length);
    bytes = joined;
    for (;;) {
      if (bytes.length < 5) break;
      const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(1);
      if (bytes.length < 5 + size) break;
      yield { last: bytes[0] >= 128, data: bytes.slice(5, 5 + size) };
      bytes = bytes.slice(5 + size);
    }
  }
}

export async function* readGrpcWeb(body) {
  for await (const { last, data } of frames(body)) {
    if (!last) {
      yield data;
      continue;
    }
    const text = new TextDecoder().decode(data);
    const code = Number(/^grpc-status: *(\d+)/m.exec(text)[1]);
    if (!code) return;
    const error = new Error(decodeURIComponent(/^grpc-message: *(.*?)\r?$/m.exec(text)?.[1] ?? ''));
    error.code = code;
    throw error;
  }
  const error = new Error('broken off');
  error.code = 14;
  throw error;
}
