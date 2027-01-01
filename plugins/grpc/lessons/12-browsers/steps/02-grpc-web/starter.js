const HEADER = 5;

export async function* readGrpcWeb(body) {
  for await (const chunk of body) {
    // Works only when each chunk is exactly one message.
    yield chunk.subarray(HEADER);
  }
}
