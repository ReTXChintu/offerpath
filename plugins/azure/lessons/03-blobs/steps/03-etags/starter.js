export async function updateJson(blob, change) {
  const text = (await blob.downloadToBuffer()).toString('utf8');
  const next = change(JSON.parse(text));
  const body = Buffer.from(JSON.stringify(next));
  await blob.uploadData(body);
  return next;
}
