async function read(blob) {
  try {
    const { etag, readableStreamBody } = await blob.download();
    const chunks = await readableStreamBody.toArray();
    return { value: JSON.parse(Buffer.concat(chunks).toString('utf8')), conditions: { ifMatch: etag } };
  } catch (error) {
    if (error.statusCode !== 404) throw error;
    return { value: {}, conditions: { ifNoneMatch: '*' } };
  }
}

export async function updateJson(blob, change) {
  for (let attempt = 1; ; attempt++) {
    const { value, conditions } = await read(blob);
    const next = change(value);
    try {
      await blob.uploadData(Buffer.from(JSON.stringify(next)), { conditions });
      return next;
    } catch (error) {
      const lostTheRace = error.statusCode === 412 || error.statusCode === 409;
      if (!lostTheRace || attempt === 20) throw error;
    }
  }
}
