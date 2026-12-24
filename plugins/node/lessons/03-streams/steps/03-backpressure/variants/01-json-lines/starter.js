export async function writeJsonLines(stream, items) {
  for (const item of items) stream.write(JSON.stringify(item) + '\n');
  stream.end();
}
