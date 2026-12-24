export async function writeMany(stream, count) {
  for (let i = 0; i < count; i++) {
    stream.write(`line ${i}\n`);
  }
  stream.end();
}
